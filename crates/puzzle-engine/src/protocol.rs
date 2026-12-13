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
//! - Anything else gets `{"status":"error","message":M}`.
//!
//! An answer always has both lists, `{"colors":[...],"edges":[...]}`. The list
//! for a kind of variable that the puzzle's `answerMode` leaves out is empty,
//! in the solutions of a response and in the answer of a check request alike.
//! An answer to a puzzle with `tileRuns` also has `"tiles":[[cell, value],
//! ...]`, a tile ID or `"."` for every cell in ascending order, and its
//! `colors` list is empty. No other answer has a `tiles` field.
//!
//! `error` means the request itself is unusable: it is not JSON, has unknown or
//! missing fields, carries an invalid puzzle, or carries an answer that does
//! not follow the answer format, for example by leaving a cell or an edge out
//! or by assigning a kind of variable the puzzle leaves out. `invalid` means a
//! complete, well-formed answer does not solve the puzzle.

use serde_json::{Value, json};

use crate::check::check;
use crate::document::{self, InputError};
use crate::solve::{DEFAULT_NODE_LIMIT, Status, solve};

/// The longest request [`respond`] reads, in bytes. A puzzle of the largest
/// supported size with a complete answer takes a small fraction of this.
pub const MAX_REQUEST_BYTES: usize = 256 * 1024;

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
            let puzzle = document::puzzle(field("puzzle")?, "puzzle")?;
            let limit = match fields.get("limit") {
                None => DEFAULT_NODE_LIMIT,
                Some(limit) => match document::integer(limit, "limit")? {
                    0 => {
                        return Err(InputError::new(
                            "limit",
                            "expected a whole number of at least 1, found 0",
                        ));
                    }
                    limit => limit,
                },
            };
            let analysis = solve(&puzzle, limit);
            let status = match analysis.status {
                Status::None => "none",
                Status::Unique => "unique",
                Status::Multiple => "multiple",
                Status::Inconclusive => "inconclusive",
            };
            let solutions: Vec<Value> = analysis
                .solutions
                .iter()
                .map(crate::Answer::to_value)
                .collect();
            Ok(json!({ "status": status, "solutions": solutions }))
        }
        "check" => {
            document::only_fields(fields, ROOT, &["op", "puzzle", "answer"])?;
            let puzzle = document::puzzle(field("puzzle")?, "puzzle")?;
            let answer = document::answer(field("answer")?, "answer", &puzzle)?;
            Ok(match check(&puzzle, &answer) {
                Ok(()) => json!({ "status": "valid" }),
                Err(message) => json!({ "status": "invalid", "message": message }),
            })
        }
        other => Err(InputError::new(
            "op",
            format!("unknown operation {other:?}; expected \"solve\" or \"check\""),
        )),
    }
}
