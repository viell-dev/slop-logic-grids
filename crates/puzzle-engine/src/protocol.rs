//! The JSON request and response format used to drive the engine from a host
//! that cannot call Rust directly, such as a browser worker.
//!
//! A request is one JSON object, and so is every response.
//!
//! - `{"op":"solve","puzzle":Puzzle,"limit":n}` analyzes a puzzle. The
//!   response is `{"status":S,"solutions":[Answer, ...]}`, where `S` is
//!   `"none"`, `"unique"`, `"multiple"`, or `"inconclusive"`. `solutions` holds
//!   no answer for `none`, one for `unique`, two different ones for `multiple`,
//!   and none or one for `inconclusive`. `limit` is optional and is the
//!   search's node budget, a whole number from 1 to 2^53 - 1; without it the
//!   budget is [`DEFAULT_NODE_LIMIT`].
//! - `{"op":"check","puzzle":Puzzle,"answer":Answer}` checks one answer. The
//!   response is `{"status":"valid"}` or `{"status":"invalid","message":M}`.
//! - `{"op":"hint",...}` explains one digit of a digit puzzle, as described
//!   below.
//! - Anything else gets `{"status":"error","message":M}`.
//!
//! An answer always has both lists, `{"colors":[...],"edges":[...]}`. The list
//! for a kind of variable that the puzzle's `answerMode` leaves out is empty,
//! in the solutions of a response and in the answer of a check request alike.
//! An answer to a puzzle with `tileRuns` also has `"tiles":[[cell, value],
//! ...]`, a tile ID or `"."` for every cell in ascending order, and its
//! `colors` list is empty. No other answer has a `tiles` field.
//!
//! A puzzle of version 11, 12 or 13 is a [`DigitPuzzle`](crate::DigitPuzzle)
//! and takes the same two requests with the same statuses and the same
//! `limit`.
//! Version 12 adds the custom groups of `rules.groups`, and an answer that
//! repeats a digit in one is `invalid` with a message naming the group by
//! its number and the two cells. Its answers are
//! `{"colors":[],"edges":[],"digits":[[cell, digit], ...]}`, with a digit for
//! every cell in ascending order, givens included, and no `tiles` field. No
//! answer to a puzzle of an earlier version has a `digits` field.
//!
//! Version 13 adds `rules.shading`, `null` or run clues for the rows and
//! columns. With `shading.digits` a list of digits, a cell is shaded exactly
//! when it holds one of them, and the answers are those of version 12. With
//! `shading.digits` `null` the shading is a second value of every cell, and
//! an answer has one more field, which it must have:
//! `"shaded":[cell, ...]`, the shaded cells in ascending order, every other
//! cell being unshaded. No other answer has a `shaded` field. An answer
//! whose line does not hold the runs of its clue is `invalid` with a message
//! naming the line, its runs, and those the clue calls for.
//!
//! A digit puzzle also takes
//! `{"op":"hint","puzzle":DigitPuzzle,"entries":[[cell, digit], ...],"limit":n}`,
//! which asks for one digit that follows from the givens and from `entries`,
//! the digits a player has put in other cells. `entries` is required and may
//! be empty or in any order; an entry for a cell or a digit the board does
//! not have, for a cell listed before, or for the cell of a given makes the
//! request an `error`, and so does a puzzle of another version. A version
//! 13 puzzle whose `rules.shading` is not `null` gets the `error`
//! `Hints are unavailable on grids with run clues.`, since no hint reads a
//! run clue. `limit` is the same optional budget as for `solve`. The
//! response is one of
//!
//! - `{"status":"hint","cell":C,"digit":D,"technique":T,"message":M}`, where
//!   `T` is `"naked-single"`, `"hidden-single"`, or `"contradiction"` and `M`
//!   explains in sentences why the empty cell `C` must hold `D`;
//! - `{"status":"no-hint","reason":R,"message":M}`, where `R` is `"complete"`
//!   for a full board without a repeat, `"conflict"` for a digit twice in a
//!   group, `"impossible"` for a board without a repeat that no answer
//!   keeps, `"stuck"` when the board can be completed and none of the three
//!   techniques gives a digit, and `"limit"` when the budget ended first.
//!
//! No response to a hint request carries an answer. See
//! [`hint_digits`] for the order in which a hint is
//! chosen and what the budget pays for.
//!
//! A puzzle of any version may carry `authorHints`, the author's written
//! advice, in any of the three requests. The list is checked as part of the
//! puzzle, so a malformed one makes the request an `error` that names the
//! hint by its place, such as `puzzle.authorHints[2]`. No operation reads a
//! well-formed one: the response is the response to the same puzzle without
//! it, at the same `limit`, and never repeats its text. Its bytes count
//! toward [`MAX_REQUEST_BYTES`] like the rest of the request.
//!
//! `error` means the request itself is unusable: it is not JSON, has unknown or
//! missing fields, carries an invalid puzzle, or carries an answer that does
//! not follow the answer format, for example by leaving a cell or an edge out
//! or by assigning a kind of variable the puzzle leaves out. `invalid` means a
//! complete, well-formed answer does not solve the puzzle.

use serde_json::{Map, Value, json};

use crate::check::check;
use crate::digits::{self, check_digits, hint_digits, solve_digits};
use crate::document::{self, InputError};
use crate::solve::{DEFAULT_NODE_LIMIT, Status, solve};

/// The longest request [`respond`] reads, in bytes. A version 14 board can
/// carry 625 separate shape templates. Even without spaces these alone can
/// take more than 256 KiB. Leave room for the other clues and a full answer.
pub const MAX_REQUEST_BYTES: usize = 1024 * 1024;

/// Answers one request. The result is always a JSON object with a `status`.
#[must_use]
pub fn respond(request: &[u8]) -> Vec<u8> {
    let response = handle(request).unwrap_or_else(|error| failure(&error.to_string()));
    response.to_string().into_bytes()
}

/// The response for a request that could not be handled.
#[must_use]
pub fn error_response(message: &str) -> Vec<u8> {
    failure(message).to_string().into_bytes()
}

fn failure(message: &str) -> Value {
    json!({ "status": "error", "message": message })
}

fn handle(request: &[u8]) -> Result<Value, InputError> {
    const ROOT: &str = "request";
    if request.len() > MAX_REQUEST_BYTES {
        return Err(InputError::new(
            ROOT,
            format!(
                "{} bytes is too long; the limit is {MAX_REQUEST_BYTES}",
                request.len()
            ),
        ));
    }
    let value: Value = serde_json::from_slice(request)
        .map_err(|error| InputError::new(ROOT, format!("not valid JSON: {error}")))?;
    let fields = document::object(&value, ROOT)?;
    let (op, _) = document::field(fields, ROOT, "op")?;
    // Paths inside the request are given from its top, without a prefix.
    let field = |name| document::field(fields, ROOT, name).map(|(value, _)| value);

    match document::string(op, "op")? {
        "solve" => {
            document::only_fields(fields, ROOT, &["op", "puzzle", "limit"])?;
            let puzzle = field("puzzle")?;
            let limit = limit_in(fields)?;
            // A digit puzzle is a document of its own with its own search.
            let (status, solutions): (Status, Vec<Value>) = if digits::is_digit_document(puzzle) {
                let puzzle = digits::puzzle(puzzle, "puzzle")?;
                let analysis = solve_digits(&puzzle, limit);
                let solutions = analysis.solutions.iter().map(crate::DigitAnswer::to_value);
                (analysis.status, solutions.collect())
            } else {
                let puzzle = document::puzzle(puzzle, "puzzle")?;
                let analysis = solve(&puzzle, limit);
                let solutions = analysis.solutions.iter().map(crate::Answer::to_value);
                (analysis.status, solutions.collect())
            };
            let status = match status {
                Status::None => "none",
                Status::Unique => "unique",
                Status::Multiple => "multiple",
                Status::Inconclusive => "inconclusive",
            };
            Ok(json!({ "status": status, "solutions": solutions }))
        }
        "check" => {
            document::only_fields(fields, ROOT, &["op", "puzzle", "answer"])?;
            let puzzle = field("puzzle")?;
            let verdict = if digits::is_digit_document(puzzle) {
                let puzzle = digits::puzzle(puzzle, "puzzle")?;
                let answer = digits::answer(field("answer")?, "answer", &puzzle)?;
                check_digits(&puzzle, &answer)
            } else {
                let puzzle = document::puzzle(puzzle, "puzzle")?;
                let answer = document::answer(field("answer")?, "answer", &puzzle)?;
                check(&puzzle, &answer)
            };
            Ok(match verdict {
                Ok(()) => json!({ "status": "valid" }),
                Err(message) => json!({ "status": "invalid", "message": message }),
            })
        }
        "hint" => {
            document::only_fields(fields, ROOT, &["op", "puzzle", "entries", "limit"])?;
            let limit = limit_in(fields)?;
            // Only a digit puzzle has hints, and its decoder says so.
            let puzzle = digits::puzzle(field("puzzle")?, "puzzle")?;
            // No proof of a hint reads a run clue, so shading rules hints
            // out whatever the entries are.
            if puzzle.shading().is_some() {
                return Ok(failure(digits::NO_HINTS_WITH_RUN_CLUES));
            }
            let entries = digits::entries(field("entries")?, "entries", &puzzle)?;
            Ok(hint_digits(&puzzle, &entries, limit)?.to_value())
        }
        other => Err(InputError::new(
            "op",
            format!("unknown operation {other:?}; expected \"solve\", \"check\", or \"hint\""),
        )),
    }
}

/// The node budget of a request: its `limit`, or [`DEFAULT_NODE_LIMIT`]
/// without one.
fn limit_in(fields: &Map<String, Value>) -> Result<u64, InputError> {
    match fields.get("limit") {
        None => Ok(DEFAULT_NODE_LIMIT),
        Some(limit) => match document::integer(limit, "limit")? {
            0 => Err(InputError::new(
                "limit",
                "expected a whole number of at least 1, found 0",
            )),
            limit => Ok(limit),
        },
    }
}
