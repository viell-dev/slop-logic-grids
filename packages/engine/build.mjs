// Builds the engine as WebAssembly, and collects the licenses of everything that ends up in it.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const target = "wasm32-unknown-unknown";
const cargo = (args, options) => execFileSync("cargo", args, { cwd: root, maxBuffer: 2 ** 28, ...options });

cargo(["build", "--locked", "--release", "-p", "logic-grids-wasm", "--target", target], { stdio: "inherit" });
const { packages, resolve, target_directory } = JSON.parse(
  cargo(["metadata", "--locked", "--format-version", "1", "--filter-platform", target], { encoding: "utf8" }),
);

/** Everything that the engine is made of. What only runs during the build isn't part of it. */
const parts = new Set(packages.filter((one) => one.name === "logic-grids-wasm").map((one) => one.id));
for (const id of parts) {
  const { deps } = resolve.nodes.find((node) => node.id === id);
  for (const { pkg, dep_kinds } of deps) if (dep_kinds.some(({ kind }) => kind === null)) parts.add(pkg);
}

const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim();
const others = packages.filter((one) => parts.has(one.id) && one.source !== null);
const notices = others.map(({ name, version, license, repository, manifest_path }) => {
  // Wherever there is a choice, MIT is one of the options.
  const choice = /\bMIT\b/.test(license) ? "MIT" : license;
  if (!["MIT", "Zlib"].includes(choice)) throw new Error(`${name} has the license ${license}. Look at it first.`);
  const folder = dirname(manifest_path);
  const file = ["LICENSE-MIT", "LICENSE"].find((one) => readdirSync(folder).includes(one));
  const own = join(here, "licenses", `${name}.txt`);
  if (!file && !existsSync(own)) throw new Error(`${name} comes without the text of its license.`);
  return `${name} ${version} (${choice})\n${repository ?? ""}\n\n${read(file ? join(folder, file) : own)}`;
});
const all = [`Logic Grids (MIT)\n\n${read(join(root, "LICENSE"))}`, ...notices, read(join(here, "licenses/rust.txt"))];

const dist = join(here, "dist");
mkdirSync(dist, { recursive: true });
copyFileSync(join(target_directory, target, "release/logic_grids_wasm.wasm"), join(dist, "engine.wasm"));
writeFileSync(join(dist, "LICENSES.txt"), `${all.join(`\n\n${"-".repeat(80)}\n\n`)}\n`);
