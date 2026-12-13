// Local rule proposals for digit puzzles: print the catalog, turn a plan into a proposal, or review
// a proposal against the saved puzzle. Input files are read as JSON data only and never run, and
// the command writes nothing but its result to standard output.
import { createRuleProposal, parseRuleJson, reviewRuleProposal } from "@logic-grids/puzzle";
import { ruleCatalog } from "./rule-catalog.mjs";
import { closeSync, constants, fstatSync, openSync, readSync, statSync } from "node:fs";

const MAX_INPUT_BYTES = 256 * 1024;
const MAX_MESSAGE_LENGTH = 2000;

const HELP = `Usage:
  node scripts/rules.mjs catalog
  node scripts/rules.mjs propose <puzzle.json> <plan.json>
  node scripts/rules.mjs review <puzzle.json> <proposal.json>
  node scripts/rules.mjs help [command]

Propose rule changes to a saved digit puzzle (versions 11 to 13) without a model or network.

Commands:
  catalog   Print the supported changes, their arguments and bounds, examples, and what cannot be
            done, as JSON.
  propose   Check a plan of changes against a saved puzzle and print a proposal file as JSON.
            The author opens the proposal in Design to compare and apply it.
  review    Check that a proposal was made from this exact puzzle, including its title and written
            hints, and print the changes it makes, its stated assumptions and the resulting puzzle
            as JSON.

Files:
  Name each file explicitly; standard input is not read. Each must be an ordinary file of at most
  ${MAX_INPUT_BYTES / 1024} KiB of strict UTF-8 JSON, without comments, trailing commas or repeated keys.
  Files are only read as data. Nothing is written, run, or sent over the network.

  A plan is {"changes": [...], "assumptions": [...]}; see the catalog for each change.
  A proposal contains the whole base puzzle: share it only where you would share the puzzle.
  Windows PowerShell 5.1 saves ">" output as UTF-16; use PowerShell 7, or pipe to
  "Set-Content -Encoding utf8", to save a proposal the editor can open.

Output:
  The result goes to standard output and diagnostics to standard error.
  Exit status 0 on success, 1 when an input is rejected or the command fails, 2 for a usage error.

Options:
  -h, --help  Show help.
  --          Treat later arguments as file names, even when they start with "-".
`;

const COMMAND_HELP = {
  catalog: `Usage: node scripts/rules.mjs catalog

Print, as JSON, the puzzle versions and sizes a plan can target, each change with its arguments and
bounds, runnable examples with the puzzles they start from, and what cannot be done.
`,
  propose: `Usage: node scripts/rules.mjs propose <puzzle.json> <plan.json>

Check the plan against the saved puzzle and print the proposal as JSON on standard output. Redirect
it to a file to share it. The whole plan is rejected, with the reasons on standard error, if any
change is unsupported, invalid, ambiguous or would leave the puzzle unchanged.

A plan is {"changes": [...], "assumptions": [...]}. Run "node scripts/rules.mjs catalog" for the
supported changes. The proposal contains the whole base puzzle, including its title and written
hints.
`,
  review: `Usage: node scripts/rules.mjs review <puzzle.json> <proposal.json>

Check that the proposal was made from this exact puzzle, including its title, written hints and
rule order, and print as JSON:
  summaries    what the changes do, worked out from the changes themselves
  assumptions  what the proposal says it assumed, unchecked
  puzzle       the resulting puzzle
A proposal made from an older or different puzzle is rejected as stale.
`,
};

/** A problem with the command line, reported with exit status 2. */
class UsageError extends Error {}

/** A rejected input, reported with exit status 1. */
class InputError extends Error {}

/**
 * Keeps a diagnostic short and printable: escapes control characters other than line breaks and
 * tabs, and cuts long messages, which could otherwise repeat large parts of a private input.
 */
function printable(text) {
  const clean = String(text).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, (c) =>
    `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return clean.length > MAX_MESSAGE_LENGTH
    ? `${clean.slice(0, MAX_MESSAGE_LENGTH)}… (message shortened)`
    : clean;
}

const fileErrors = {
  ENOENT: "does not exist",
  ENOTDIR: "does not exist",
  EACCES: "cannot be read: permission denied",
  EPERM: "cannot be read: permission denied",
  EISDIR: "is a directory, not an ordinary file",
  ELOOP: "is a link that cannot be followed",
  ENAMETOOLONG: "has a name that is too long",
};

const fileError = (error) =>
  fileErrors[error?.code] ?? `cannot be read (${error?.code ?? "unknown error"})`;

/** Reads a named ordinary file of at most `MAX_INPUT_BYTES` as UTF-8 text. */
function readInput(path, label) {
  const name = `${label} ${JSON.stringify(path)}`;
  const tooLarge = () =>
    new InputError(`${name} is larger than the ${MAX_INPUT_BYTES / 1024} KiB limit`);
  let stats;
  try {
    stats = statSync(path);
  } catch (error) {
    throw new InputError(`${name} ${fileError(error)}`);
  }
  if (!stats.isFile()) throw new InputError(`${name} is not an ordinary file`);
  if (stats.size > MAX_INPUT_BYTES) throw tooLarge();
  let fd;
  try {
    // Do not wait on a pipe or device that replaced the file after the check above.
    fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  } catch (error) {
    throw new InputError(`${name} ${fileError(error)}`);
  }
  try {
    if (!fstatSync(fd).isFile()) throw new InputError(`${name} is not an ordinary file`);
    const buffer = Buffer.alloc(MAX_INPUT_BYTES + 1);
    let length = 0;
    for (;;) {
      const read = readSync(fd, buffer, length, buffer.length - length, null);
      if (read === 0) break;
      length += read;
      if (length > MAX_INPUT_BYTES) throw tooLarge();
    }
    try {
      // A leading byte order mark is dropped; any invalid byte rejects the file.
      return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, length));
    } catch {
      throw new InputError(`${name} is not UTF-8 text`);
    }
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError(`${name} ${fileError(error)}`);
  } finally {
    closeSync(fd);
  }
}

/**
 * Reads a named file as strict JSON with the same rules the editor uses: repeated keys and deep
 * nesting are rejected, and syntax errors do not quote the input.
 */
function readJson(path, label) {
  const text = readInput(path, label);
  try {
    return parseRuleJson(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new InputError(`${label} ${JSON.stringify(path)}: ${message}`);
  }
}

/** Runs a package function, turning its validation errors into rejected input. */
function check(name, run) {
  try {
    return run();
  } catch (error) {
    if (error instanceof Error && !(error instanceof TypeError || error instanceof RangeError)) {
      throw new InputError(`${name}: ${error.message}`);
    }
    throw error;
  }
}

const commands = {
  catalog() {
    return {
      kind: "logic-grids-rule-catalog",
      version: 1,
      commands: {
        catalog: "node scripts/rules.mjs catalog: print this catalog.",
        propose:
          "node scripts/rules.mjs propose <puzzle.json> <plan.json>: check the plan against the saved puzzle and print a proposal. Nothing is written or sent anywhere.",
        review:
          "node scripts/rules.mjs review <puzzle.json> <proposal.json>: check that the proposal was made from this exact puzzle and print what it changes, its stated assumptions and the resulting puzzle.",
      },
      inputs: {
        maxFileBytes: MAX_INPUT_BYTES,
        encoding: "UTF-8, optionally with a byte order mark",
        syntax:
          "Strict JSON without repeated keys or more than 64 levels of nesting. Files are only read as data, never run.",
      },
      ...ruleCatalog,
    };
  },
  propose(puzzlePath, planPath) {
    const base = readJson(puzzlePath, "Puzzle");
    const plan = readJson(planPath, "Plan");
    return check("Plan rejected", () => createRuleProposal(base, plan));
  },
  review(puzzlePath, proposalPath) {
    const current = readJson(puzzlePath, "Puzzle");
    const input = readJson(proposalPath, "Proposal");
    const review = check("Proposal rejected", () => reviewRuleProposal(current, input));
    return {
      summaries: review.summaries,
      assumptions: review.proposal.assumptions,
      puzzle: review.puzzle,
    };
  },
};

const operandCounts = { catalog: 0, propose: 2, review: 2 };

/** Splits the arguments into a command and its file names, or a request for help. */
function parseArguments(args) {
  const words = [];
  let help = false;
  let files = false;
  for (const arg of args) {
    if (files) words.push(arg);
    else if (arg === "--") files = true;
    else if (arg === "-h" || arg === "--help") help = true;
    else if (arg === "-") throw new UsageError("Standard input is not read; name a file");
    else if (arg.startsWith("-")) throw new UsageError(`Unknown option ${JSON.stringify(arg)}`);
    else words.push(arg);
  }
  const [command, ...operands] = words;
  if (command === "help") {
    const [topic] = operands;
    if (operands.length > 1 || (topic !== undefined && !Object.hasOwn(COMMAND_HELP, topic))) {
      throw new UsageError(`Unknown help topic ${JSON.stringify(operands.join(" "))}`);
    }
    return { help: topic ?? true };
  }
  if (command === undefined) {
    if (help) return { help: true };
    throw new UsageError("Name a command");
  }
  if (!Object.hasOwn(commands, command)) {
    throw new UsageError(`Unknown command ${JSON.stringify(command)}`);
  }
  if (help) return { help: command };
  const count = operandCounts[command];
  if (operands.length !== count) {
    const wanted = count === 0 ? "no files" : `${count} files`;
    throw new UsageError(`${command} takes ${wanted}, not ${operands.length}`);
  }
  return { command, operands };
}

/** Keep the command independent of the process streams so a failed run emits no partial JSON. */
export function runRules(args) {
  try {
    const { help, command, operands } = parseArguments(args);
    const stdout = help === undefined
      ? JSON.stringify(commands[command](...operands), null, 2) + "\n"
      : help === true ? HELP : COMMAND_HELP[help];
    return { code: 0, stdout, stderr: "" };
  } catch (error) {
    const usage = error instanceof UsageError;
    const label = usage || error instanceof InputError ? "error" : "internal error";
    const message = printable(error instanceof Error ? error.message : String(error));
    const hint = usage ? 'Run "node scripts/rules.mjs --help" for usage.\n' : "";
    return { code: usage ? 2 : 1, stdout: "", stderr: `${label}: ${message}\n${hint}` };
  }
}

if (import.meta.main) {
  const result = runRules(process.argv.slice(2));
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.code;
}
