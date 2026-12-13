//! WebAssembly interface to the Logic Grids puzzle engine.
//!
//! The module imports nothing and exports its `memory` and three functions.
//! A host exchanges one JSON request for one JSON response, both UTF-8, in the
//! format described by [`puzzle_engine::protocol`]:
//!
//! 1. `alloc(len)` reserves `len` bytes for a request and returns their
//!    address. It returns 0 when `len` is 0 or more than
//!    [`MAX_REQUEST_BYTES`]; nothing is reserved then.
//! 2. The host writes the request into `memory` at that address.
//! 3. `run(ptr, len)` takes the address and length from step 1, releases the
//!    request, and returns the address of the response.
//! 4. `result_len()` returns the length of that response in bytes. The
//!    response stays where it is until the next `run`.
//!
//! `memory` can grow during `alloc` and `run`, which replaces its buffer in a
//! JavaScript host, so views of it must be made after the call they follow.
//!
//! The module keeps one request and one response and frees the previous ones
//! as it goes, so a host can repeat the exchange indefinitely. Misuse is
//! reported, not trusted: `run` only ever reads the buffer `alloc` handed out,
//! and answers a pointer or length that does not match it with an error
//! response. The search has no way to be interrupted from outside; a host
//! that needs to cancel one runs the module in a worker and ends the worker.

use std::ptr;
use std::sync::{Mutex, PoisonError};

use puzzle_engine::protocol::{self, MAX_REQUEST_BYTES};

/// The request being written by the host and the latest response.
struct Exchange {
    request: Vec<u8>,
    response: Vec<u8>,
}

impl Exchange {
    const fn new() -> Self {
        Self {
            request: Vec::new(),
            response: Vec::new(),
        }
    }

    fn alloc(&mut self, len: usize) -> *mut u8 {
        if len == 0 || len > MAX_REQUEST_BYTES {
            self.request = Vec::new();
            return ptr::null_mut();
        }
        self.request = vec![0; len];
        self.request.as_mut_ptr()
    }

    fn run(&mut self, ptr: *const u8, len: usize) -> *const u8 {
        let request = std::mem::take(&mut self.request);
        self.response = if request.is_empty() {
            protocol::error_response("run was called without a request; call alloc first")
        } else if !ptr::eq(ptr, request.as_ptr()) || len != request.len() {
            protocol::error_response(
                "run was called with a different address or length than alloc gave",
            )
        } else {
            protocol::respond(&request)
        };
        self.response.as_ptr()
    }

    fn result_len(&self) -> usize {
        self.response.len()
    }
}

static EXCHANGE: Mutex<Exchange> = Mutex::new(Exchange::new());

fn with_exchange<T>(action: impl FnOnce(&mut Exchange) -> T) -> T {
    // A panic cannot leave the exchange half-updated in a way that matters:
    // both buffers are replaced whole.
    action(&mut EXCHANGE.lock().unwrap_or_else(PoisonError::into_inner))
}

/// Reserves `len` bytes for a request and returns their address, or 0 when
/// `len` is 0 or more than [`MAX_REQUEST_BYTES`].
#[expect(unsafe_code, reason = "the host finds this export by its name")]
#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    with_exchange(|exchange| exchange.alloc(len))
}

/// Answers the request at `ptr`, which must be the address and length from the
/// latest [`alloc`], and returns the address of the response.
#[expect(unsafe_code, reason = "the host finds this export by its name")]
#[unsafe(no_mangle)]
pub extern "C" fn run(ptr: *const u8, len: usize) -> *const u8 {
    with_exchange(|exchange| exchange.run(ptr, len))
}

/// The length in bytes of the response from the latest [`run`].
#[expect(unsafe_code, reason = "the host finds this export by its name")]
#[unsafe(no_mangle)]
pub extern "C" fn result_len() -> usize {
    with_exchange(|exchange| exchange.result_len())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SOLVE: &[u8] = br#"{"op":"solve","puzzle":{"version":1,"title":"","width":1,"height":1,"holes":[],"colors":[[0,"blue"]],"edges":[],"rules":{"alternate":false,"regionSize":null}}}"#;

    /// Performs one exchange the way a host does, except that the request is
    /// copied in through the buffer's owner instead of the raw address.
    fn exchange(state: &mut Exchange, request: &[u8]) -> String {
        let address = state.alloc(request.len());
        assert!(!address.is_null());
        state.request.copy_from_slice(request);
        let response = state.run(address, request.len());
        assert!(ptr::eq(response, state.response.as_ptr()));
        assert_eq!(state.result_len(), state.response.len());
        String::from_utf8(state.response.clone()).expect("responses are UTF-8")
    }

    #[test]
    fn answers_a_request() {
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, SOLVE),
            r#"{"solutions":[{"colors":[[0,"blue"]],"edges":[]}],"status":"unique"}"#
        );
    }

    #[test]
    fn answers_a_version_2_request_with_an_empty_list_for_what_it_leaves_out() {
        const COLORS: &[u8] = br#"{"op":"solve","puzzle":{"version":2,"title":"","width":2,"height":1,"holes":[],"answerMode":"colors","colors":[[0,"blue"]],"edges":[],"relations":[[0,1,"different"]],"rules":{"alternate":false,"regionSize":null}}}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, COLORS),
            r#"{"solutions":[{"colors":[[0,"blue"],[1,"yellow"]],"edges":[]}],"status":"unique"}"#
        );
    }

    #[test]
    fn answers_a_version_3_request_about_regions_of_one_shape() {
        // Six cells to divide into two corners of three, with the first two
        // cells joined. The two rows have the right size and the wrong shape.
        const SHAPED: &[u8] = br#"{"op":"solve","puzzle":{"version":3,"title":"","width":3,"height":2,"holes":[],"answerMode":"borders","colors":[],"edges":[[0,1,"open"]],"relations":[],"rules":{"alternate":false,"regionSize":null,"regionShape":{"cells":[[0,0],[0,1],[1,1]],"transformations":"rotations"}}}}"#;
        const ANSWER: &str = r#"{"colors":[],"edges":[[0,1,"open"],[0,3,"open"],[1,2,"border"],[1,4,"border"],[2,5,"open"],[3,4,"border"],[4,5,"open"]]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, SHAPED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(SHAPED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        let rows = check.replace(ANSWER, r#"{"colors":[],"edges":[[0,1,"open"],[0,3,"border"],[1,2,"open"],[1,4,"border"],[2,5,"border"],[3,4,"open"],[4,5,"open"]]}"#);
        let response = exchange(&mut state, rows.as_bytes());
        assert!(response.contains(r#""status":"invalid""#), "{response}");
        assert!(response.contains("required shape"), "{response}");
    }

    #[test]
    fn answers_a_version_4_request_about_runs_along_lines() {
        // Six cells to color. The rows hold a run of two blue cells and a run
        // of one, the first column a run of two, and the last column none.
        const CLUED: &[u8] = br#"{"op":"solve","puzzle":{"version":4,"title":"","width":3,"height":2,"holes":[],"answerMode":"colors","colors":[],"edges":[],"relations":[],"rules":{"alternate":false,"regionSize":null,"regionShape":null,"runs":{"ink":"blue","rows":[[2],[1]],"columns":[[2],null,[]]}}}}"#;
        const ANSWER: &str = r#"{"colors":[[0,"blue"],[1,"blue"],[2,"yellow"],[3,"blue"],[4,"yellow"],[5,"yellow"]],"edges":[]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, CLUED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(CLUED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        // The lower blue cell moved one place right keeps both rows as they
        // were and breaks the run in the first column.
        let moved = check.replace(r#"[3,"blue"],[4,"yellow"]"#, r#"[3,"yellow"],[4,"blue"]"#);
        let response = exchange(&mut state, moved.as_bytes());
        assert!(response.contains(r#""status":"invalid""#), "{response}");
        assert!(response.contains("Column A"), "{response}");

        // Without its clue the first column no longer decides the lower row,
        // and a clue no line can hold leaves nothing.
        let free = request.replace(r#""columns":[[2],null,[]]"#, r#""columns":[null,null,[]]"#);
        let response = exchange(&mut state, free.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        let overfull = request.replace(r#""rows":[[2],[1]]"#, r#""rows":[[2],[8]]"#);
        assert_eq!(
            exchange(&mut state, overfull.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
    }

    #[test]
    fn answers_a_version_5_request_about_region_areas() {
        // A ring of eight cells around a hole. The cell at the top left lies
        // in a region of three, the next in one of two, and the last in one
        // of three, which leaves one way to draw the borders.
        const MARKED: &[u8] = br#"{"op":"solve","puzzle":{"version":5,"title":"","width":3,"height":3,"holes":[4],"answerMode":"borders","colors":[],"edges":[],"relations":[],"areas":[[0,3],[1,2],[8,3]],"rules":{"alternate":false,"regionSize":null,"regionShape":null,"runs":null}}}"#;
        const ANSWER: &str = r#"{"colors":[],"edges":[[0,1,"border"],[0,3,"open"],[1,2,"open"],[2,5,"border"],[3,6,"open"],[5,8,"open"],[6,7,"border"],[7,8,"open"]]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, MARKED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(MARKED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        // Cutting the last cell off from its neighbor leaves it in a region
        // of two.
        let cut = check.replace(r#"[5,8,"open"]"#, r#"[5,8,"border"]"#);
        assert_eq!(
            exchange(&mut state, cut.as_bytes()),
            r#"{"message":"C3 is in a region of 2 cells. Its number calls for 3.","status":"invalid"}"#
        );

        // Other numbers in the last cell leave two answers or none, and an
        // older version has no such field.
        let two = request.replace("[8,3]", "[8,2]");
        let response = exchange(&mut state, two.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        let four = request.replace("[8,3]", "[8,4]");
        assert_eq!(
            exchange(&mut state, four.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
        let older = request.replace(r#""version":5"#, r#""version":4"#);
        assert_eq!(
            exchange(&mut state, older.as_bytes()),
            r#"{"message":"puzzle: unknown field \"areas\"","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_version_6_request_about_size_differences() {
        // The same ring with a difference on three of its sides: none
        // between the regions of the first two cells, one across the side
        // below the top right cell, and two across the side below the middle
        // left cell. That leaves one way to draw the borders.
        const COMPARED: &[u8] = br#"{"op":"solve","puzzle":{"version":6,"title":"","width":3,"height":3,"holes":[4],"answerMode":"borders","colors":[],"edges":[],"relations":[],"areas":[],"differences":[[3,6,2],[0,1,0],[2,5,1]],"rules":{"alternate":false,"regionSize":null,"regionShape":null,"runs":null}}}"#;
        const ANSWER: &str = r#"{"colors":[],"edges":[[0,1,"open"],[0,3,"open"],[1,2,"border"],[2,5,"border"],[3,6,"border"],[5,8,"open"],[6,7,"border"],[7,8,"border"]]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, COMPARED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(COMPARED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        // Joining the top right cell to the region of three makes it two
        // cells larger than the region below it, where the side allows one.
        let joined = check.replace(r#"[1,2,"border"]"#, r#"[1,2,"open"]"#);
        assert_eq!(
            exchange(&mut state, joined.as_bytes()),
            r#"{"message":"C1 is in a region of 4 cells and C2 is in a region of 2 cells, a difference of 2. The clue between them calls for 1.","status":"invalid"}"#
        );

        // Other differences on the last side leave two answers or none, and
        // an older version has no such field.
        let three = request.replace("[3,6,2]", "[3,6,3]");
        let response = exchange(&mut state, three.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        let four = request.replace("[3,6,2]", "[3,6,4]");
        assert_eq!(
            exchange(&mut state, four.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
        let older = request.replace(r#""version":6"#, r#""version":5"#);
        assert_eq!(
            exchange(&mut state, older.as_bytes()),
            r#"{"message":"puzzle: unknown field \"differences\"","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_version_7_request_about_shapes_in_cells() {
        // Three columns and two rows with a tee of four cells in the first
        // cell. The tee lies along the top row with its stem below the
        // middle, which leaves the other two cells alone.
        const SHAPED: &[u8] = br#"{"op":"solve","puzzle":{"version":7,"title":"","width":3,"height":2,"holes":[],"answerMode":"borders","colors":[],"edges":[],"relations":[],"areas":[],"differences":[],"shapes":[[0,{"cells":[[0,0],[1,0],[2,0],[1,1]],"transformations":"rotations"}]],"rules":{"alternate":false,"regionSize":null,"regionShape":null,"runs":null}}}"#;
        const ANSWER: &str = r#"{"colors":[],"edges":[[0,1,"open"],[0,3,"border"],[1,2,"open"],[1,4,"open"],[2,5,"border"],[3,4,"border"],[4,5,"border"]]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, SHAPED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(SHAPED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        // Moving the stem under the first cell keeps four cells and loses
        // the tee.
        let bent = check
            .replace(r#"[0,3,"border"]"#, r#"[0,3,"open"]"#)
            .replace(r#"[1,4,"open"]"#, r#"[1,4,"border"]"#);
        assert_eq!(
            exchange(&mut state, bent.as_bytes()),
            r#"{"message":"The region containing A1 does not match the shape in A1, which may be turned but not flipped.","status":"invalid"}"#
        );

        // From the middle of the top row the tee can lie either way up, its
        // mirrored neighbor has no room over the first cell, and an older
        // version has no such field.
        let middle = request.replace(r#"[[0,{"cells""#, r#"[[1,{"cells""#);
        let response = exchange(&mut state, middle.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        let mirrored = request.replace("[[0,0],[1,0],[2,0],[1,1]]", "[[1,0],[2,0],[0,1],[1,1]]");
        assert_eq!(
            exchange(&mut state, mirrored.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
        let older = request.replace(r#""version":7"#, r#""version":6"#);
        assert_eq!(
            exchange(&mut state, older.as_bytes()),
            r#"{"message":"puzzle: unknown field \"shapes\"","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_version_8_request_about_counted_cells() {
        // Three columns and two rows with the first cell blue, one blue cell
        // in the first row, one on a path from the second row around the
        // last column, and different colors in the middle column.
        const COUNTED: &[u8] = br#"{"op":"solve","puzzle":{"version":8,"title":"","width":3,"height":2,"holes":[],"answerMode":"colors","colors":[[0,"blue"]],"edges":[],"relations":[[1,4,"different"]],"areas":[],"differences":[],"shapes":[],"counts":[{"color":"blue","count":1,"target":{"kind":"row","index":0},"display":"start"},{"color":"blue","count":1,"target":{"kind":"path","cells":[3,4,1,2,5]},"display":"solid"}],"rules":{"alternate":false,"regionSize":null,"regionShape":null,"runs":null}}}"#;
        const ANSWER: &str = r#"{"colors":[[0,"blue"],[1,"yellow"],[2,"yellow"],[3,"yellow"],[4,"blue"],[5,"yellow"]],"edges":[]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, COUNTED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(COUNTED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        // A second blue cell at the end of the path is one too many.
        let extra = check.replace(r#"[5,"yellow"]"#, r#"[5,"blue"]"#);
        assert_eq!(
            exchange(&mut state, extra.as_bytes()),
            r#"{"message":"The path from A2 to C2 has 2 blue cells out of 5. Count #2 calls for 1.","status":"invalid"}"#
        );

        // Two blue cells on the path leave two answers and none leaves no
        // answer, a path drawn backwards and dashed counts the same cells,
        // and an older version has no such field.
        let two = request.replace(
            r#""count":1,"target":{"kind":"path""#,
            r#""count":2,"target":{"kind":"path""#,
        );
        let response = exchange(&mut state, two.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        let zero = request.replace(
            r#""count":1,"target":{"kind":"path""#,
            r#""count":0,"target":{"kind":"path""#,
        );
        assert_eq!(
            exchange(&mut state, zero.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
        let redrawn = request
            .replace("[3,4,1,2,5]", "[5,2,1,4,3]")
            .replace(r#""display":"solid""#, r#""display":"dashed""#);
        assert_eq!(
            exchange(&mut state, redrawn.as_bytes()),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );
        let older = request.replace(r#""version":8"#, r#""version":7"#);
        assert_eq!(
            exchange(&mut state, older.as_bytes()),
            r#"{"message":"puzzle: unknown field \"counts\"","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_version_9_request_about_conditions_along_paths() {
        // Three columns and two rows with the first cell blue, one blue cell
        // in the first row and two in the second, a pattern of steps from A1
        // to C2 that must not hold as a whole, and a path from A2 to C1 on
        // which at least one step must match.
        const CHAINED: &[u8] = br#"{"op":"solve","puzzle":{"version":9,"title":"","width":3,"height":2,"holes":[],"answerMode":"colors","colors":[[0,"blue"]],"edges":[],"relations":[],"areas":[],"differences":[],"shapes":[],"counts":[{"color":"blue","count":1,"target":{"kind":"row","index":0},"display":"start"},{"color":"blue","count":2,"target":{"kind":"row","index":1},"display":"start"}],"chains":[{"cells":[0,1,4,5],"steps":["different","different","same"],"join":"all","negate":true,"display":"solid"},{"cells":[3,4,1,2],"steps":["same","different","different"],"join":"any","negate":false,"display":"solid"}],"rules":{"alternate":false,"regionSize":null,"regionShape":null,"runs":null}}}"#;
        const ANSWER: &str = r#"{"colors":[[0,"blue"],[1,"yellow"],[2,"yellow"],[3,"blue"],[4,"blue"],[5,"yellow"]],"edges":[]}"#;
        const WHOLE: &str = r#"{"colors":[[0,"blue"],[1,"yellow"],[2,"yellow"],[3,"yellow"],[4,"blue"],[5,"blue"]],"edges":[]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, CHAINED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(CHAINED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        // The answer that follows the whole first pattern is refused.
        let whole = check.replace(ANSWER, WHOLE);
        assert_eq!(
            exchange(&mut state, whole.as_bytes()),
            r#"{"message":"Path condition #1 from A1 to C2. A1 and B1 have different colors. The step is marked different. At least one step must fail, but every step matches.","status":"invalid"}"#
        );

        // Requiring the whole pattern leaves that answer alone, requiring
        // every step of it to fail leaves none, a path read from its other
        // end and dashed asks the same, turning the cells alone asks
        // something else, and an older version has no such field.
        let first = r#""join":"all","negate":true"#;
        let required = request.replace(first, r#""join":"all","negate":false"#);
        assert_eq!(
            exchange(&mut state, required.as_bytes()),
            format!(r#"{{"solutions":[{WHOLE}],"status":"unique"}}"#)
        );
        let no_step = request.replace(first, r#""join":"any","negate":true"#);
        assert_eq!(
            exchange(&mut state, no_step.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
        let turned = request
            .replace("[3,4,1,2]", "[2,1,4,3]")
            .replace(
                r#"["same","different","different"]"#,
                r#"["different","different","same"]"#,
            )
            .replace(r#""display":"solid""#, r#""display":"dashed""#);
        assert_eq!(
            exchange(&mut state, turned.as_bytes()),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );
        let cells_only = request.replace("[3,4,1,2]", "[2,1,4,3]");
        let response = exchange(&mut state, cells_only.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        let older = request.replace(r#""version":9"#, r#""version":8"#);
        assert_eq!(
            exchange(&mut state, older.as_bytes()),
            r#"{"message":"puzzle: unknown field \"chains\"","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_version_10_request_about_runs_of_tiles() {
        // Three columns and two rows over a solid tile and two split tiles
        // that differ only in their diagonal. The two Ws need a gap, and A
        // may touch B.
        const TILED: &[u8] = br##"{"op":"solve","puzzle":{"version":10,"title":"","width":3,"height":2,"holes":[],"answerMode":"colors","colors":[],"edges":[],"relations":[],"areas":[],"differences":[],"shapes":[],"counts":[],"chains":[],"tileRuns":{"background":"#161820","inks":[{"id":1,"color":"#ffffff"},{"id":2,"color":"#187ea8"},{"id":3,"color":"#ffb54d"}],"tiles":[{"id":"W","kind":"solid","ink":1},{"id":"A","kind":"rising","top":2,"bottom":3},{"id":"B","kind":"falling","top":2,"bottom":3}],"fixed":[],"rows":[[[1,"W"],[1,"W"]],[[1,"A"],[1,"B"]]],"columns":[[[1,"W"],[1,"A"]],[[1,"B"]],[[1,"W"]]]},"rules":{"alternate":false,"regionSize":null,"regionShape":null,"runs":null}}}"##;
        const ANSWER: &str =
            r#"{"colors":[],"edges":[],"tiles":[[0,"W"],[1,"."],[2,"W"],[3,"A"],[4,"B"],[5,"."]]}"#;
        const APART: &str =
            r#"{"colors":[],"edges":[],"tiles":[[0,"W"],[1,"."],[2,"W"],[3,"A"],[4,"."],[5,"B"]]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, TILED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(TILED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        // The second row can hold its runs in another way, which the
        // columns refuse.
        let apart = check.replace(ANSWER, APART);
        assert_eq!(
            exchange(&mut state, apart.as_bytes()),
            r#"{"message":"Column B has no tiles. The clue calls for 1B.","status":"invalid"}"#
        );
        // An answer without its tiles is no answer to this puzzle.
        let bare = check.replace(ANSWER, r#"{"colors":[],"edges":[]}"#);
        assert_eq!(
            exchange(&mut state, bare.as_bytes()),
            r#"{"message":"answer: missing field \"tiles\"","status":"error"}"#
        );

        // Swapping A and B in the columns alone leaves no answer, repainting
        // an ink changes nothing, a puzzle without tile runs keeps the two
        // colors, and an older version has no such field.
        let columns = r#""columns":[[[1,"W"],[1,"A"]],[[1,"B"]],[[1,"W"]]]"#;
        let swapped = request.replace(
            columns,
            r#""columns":[[[1,"W"],[1,"B"]],[[1,"A"]],[[1,"W"]]]"#,
        );
        assert_eq!(
            exchange(&mut state, swapped.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
        let repainted = request.replace("#187ea8", "#FFB54D");
        assert_eq!(
            exchange(&mut state, repainted.as_bytes()),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );
        let start = request
            .find(r#"{"background""#)
            .expect("the request has tile runs");
        let end = request.find(r#","rules""#).expect("the request has rules");
        let plain = format!("{}null{}", &request[..start], &request[end..]);
        let response = exchange(&mut state, plain.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        assert!(!response.contains("tiles"), "{response}");
        let older = plain.replace(r#""version":10"#, r#""version":9"#);
        assert_eq!(
            exchange(&mut state, older.as_bytes()),
            r#"{"message":"puzzle: unknown field \"tileRuns\"","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_version_11_request_about_digits_in_groups() {
        // Four by four with two by two boxes. The six givens leave one way
        // to write 1 to 4 once in every row, column, and box.
        const DIGITS: &[u8] = br#"{"op":"solve","puzzle":{"version":11,"title":"Four corners","width":4,"height":4,"givens":[[1,2],[5,4],[6,1],[9,1],[10,2],[14,4]],"rules":{"boxes":{"width":2,"height":2}}}}"#;
        const ANSWER: &str = r#"{"colors":[],"digits":[[0,1],[1,2],[2,3],[3,4],[4,3],[5,4],[6,1],[7,2],[8,4],[9,1],[10,2],[11,3],[12,2],[13,3],[14,4],[15,1]],"edges":[]}"#;
        const SECOND: &str = r#"{"colors":[],"digits":[[0,4],[1,2],[2,3],[3,1],[4,2],[5,4],[6,1],[7,3],[8,3],[9,1],[10,2],[11,4],[12,1],[13,3],[14,4],[15,2]],"edges":[]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, DIGITS),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(DIGITS);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        // The other way to fill the rows and columns keeps every given and
        // repeats digits in the boxes.
        let other = check.replace(ANSWER, SECOND);
        let response = exchange(&mut state, other.as_bytes());
        assert!(response.contains(r#""status":"invalid""#), "{response}");
        assert!(
            response.contains("B1") && response.contains("A2"),
            "{response}"
        );
        // A changed given is named by its coordinate.
        let changed = check.replace("[0,1],[1,2],[2,3]", "[0,1],[1,3],[2,2]");
        let response = exchange(&mut state, changed.as_bytes());
        assert!(response.contains(r#""status":"invalid""#), "{response}");
        assert!(response.contains("B1"), "{response}");
        // An answer that leaves a cell out, or has no digits at all, is no
        // answer to this puzzle.
        let short = check.replace(",[15,1]", "");
        let response = exchange(&mut state, short.as_bytes());
        assert!(response.contains(r#""status":"error""#), "{response}");
        let bare = check.replace(ANSWER, r#"{"colors":[],"edges":[]}"#);
        let response = exchange(&mut state, bare.as_bytes());
        assert!(response.contains(r#""status":"error""#), "{response}");

        // Without boxes both fillings are answers, a repeated given leaves
        // none whatever the budget, a blank nine by nine is beyond a budget
        // of one, and a cell numbered 80 exists only there.
        let boxes = r#"{"boxes":{"width":2,"height":2}}"#;
        let plain = request.replace(boxes, r#"{"boxes":null}"#);
        let response = exchange(&mut state, plain.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        assert!(
            response.contains(ANSWER) && response.contains(SECOND),
            "{response}"
        );
        let both = check
            .replace(boxes, r#"{"boxes":null}"#)
            .replace(ANSWER, SECOND);
        assert_eq!(
            exchange(&mut state, both.as_bytes()),
            r#"{"status":"valid"}"#
        );
        let clash = request
            .replace("[[1,2],", "[[0,2],[1,2],")
            .replacen('{', r#"{"limit":1,"#, 1);
        assert_eq!(
            exchange(&mut state, clash.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
        let nine = r#"{"op":"solve","limit":1,"puzzle":{"version":11,"title":"","width":9,"height":9,"givens":[[80,9]],"rules":{"boxes":{"width":3,"height":3}}}}"#;
        let response = exchange(&mut state, nine.as_bytes());
        assert!(
            response.contains(r#""status":"inconclusive""#),
            "{response}"
        );
        let response = exchange(&mut state, nine.replace(r#""limit":1,"#, "").as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        assert!(response.contains("[80,9]]"), "{response}");
        let outside = request.replace("[14,4]]", "[80,4]]");
        let response = exchange(&mut state, outside.as_bytes());
        assert!(response.contains(r#""status":"error""#), "{response}");

        // An earlier version has no such fields, and its answers no digits.
        let older = request.replace(r#""version":11"#, r#""version":10"#);
        let response = exchange(&mut state, older.as_bytes());
        assert!(response.contains(r#""status":"error""#), "{response}");
        let carried = String::from_utf8_lossy(SOLVE)
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen(
                '{',
                r#"{"answer":{"colors":[[0,"blue"]],"edges":[],"digits":[[0,1]]},"#,
                1,
            );
        assert_eq!(
            exchange(&mut state, carried.as_bytes()),
            r#"{"message":"answer: unknown field \"digits\"","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_version_12_request_about_custom_groups() {
        // Four by four with boxes. The three givens leave six boards, a
        // group of three cells two of those, and a group of two the one.
        const GROUPED: &[u8] = br#"{"op":"solve","puzzle":{"version":12,"title":"Three and two","width":4,"height":4,"givens":[[6,1],[7,2],[11,3]],"rules":{"boxes":{"width":2,"height":2},"groups":[[5,9,14],[5,10]]}}}"#;
        const ANSWER: &str = r#"{"colors":[],"digits":[[0,1],[1,2],[2,3],[3,4],[4,4],[5,3],[6,1],[7,2],[8,2],[9,1],[10,4],[11,3],[12,3],[13,4],[14,2],[15,1]],"edges":[]}"#;
        // Another board of the givens, with 4 at both B2 and C3.
        const NEAR: &str = r#"{"colors":[],"digits":[[0,1],[1,2],[2,3],[3,4],[4,3],[5,4],[6,1],[7,2],[8,2],[9,1],[10,4],[11,3],[12,4],[13,3],[14,2],[15,1]],"edges":[]}"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, GROUPED),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        let request = String::from_utf8_lossy(GROUPED);
        let check = request
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', &format!(r#"{{"answer":{ANSWER},"#), 1);
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );
        let near = check.replace(ANSWER, NEAR);
        assert_eq!(
            exchange(&mut state, near.as_bytes()),
            r#"{"message":"Group 2 has 4 in both B2 and C3.","status":"invalid"}"#
        );
        // Without the second group that board is an answer too, and with
        // the group moved to B2 and A4 there is none.
        let first_only = request.replace(",[5,10]]", "]");
        let response = exchange(&mut state, first_only.as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");
        let near_alone = near.replace(",[5,10]]", "]");
        assert_eq!(
            exchange(&mut state, near_alone.as_bytes()),
            r#"{"status":"valid"}"#
        );
        let moved = request.replace("[5,10]", "[5,12]");
        assert_eq!(
            exchange(&mut state, moved.as_bytes()),
            r#"{"solutions":[],"status":"none"}"#
        );
        // The same groups in another order, and listed again, change nothing.
        let turned = request.replace("[[5,9,14],[5,10]]", "[[10,5],[14,5,9],[5,10]]");
        assert_eq!(
            exchange(&mut state, turned.as_bytes()),
            format!(r#"{{"solutions":[{ANSWER}],"status":"unique"}}"#)
        );

        // A blank 9 by 9 board with a diagonal is inconclusive on one node.
        let nine = r#"{"op":"solve","limit":1,"puzzle":{"version":12,"title":"","width":9,"height":9,"givens":[],"rules":{"boxes":{"width":3,"height":3},"groups":[[0,10,20,30,40,50,60,70,80]]}}}"#;
        let response = exchange(&mut state, nine.as_bytes());
        assert!(
            response.contains(r#""status":"inconclusive""#),
            "{response}"
        );
        let response = exchange(&mut state, nine.replace(r#""limit":1,"#, "").as_bytes());
        assert!(response.contains(r#""status":"multiple""#), "{response}");

        // A cell listed twice, a group of one, and a missing list are
        // malformed; version 11 has no such field, version 13 needs its
        // shading too, and version 15 has no reader.
        for (from, to) in [
            ("[5,10]", "[5,5]"),
            ("[5,10]", "[5]"),
            (r#","groups":[[5,9,14],[5,10]]"#, ""),
        ] {
            let response = exchange(&mut state, request.replace(from, to).as_bytes());
            assert!(response.contains(r#""status":"error""#), "{response}");
        }
        let older = request.replace(r#""version":12"#, r#""version":11"#);
        assert_eq!(
            exchange(&mut state, older.as_bytes()),
            r#"{"message":"puzzle.rules: unknown field \"groups\"","status":"error"}"#
        );
        let next = request.replace(r#""version":12"#, r#""version":13"#);
        assert_eq!(
            exchange(&mut state, next.as_bytes()),
            r#"{"message":"puzzle.rules: missing field \"shading\"","status":"error"}"#
        );
        let newer = request.replace(r#""version":12"#, r#""version":15"#);
        assert_eq!(
            exchange(&mut state, newer.as_bytes()),
            r#"{"message":"puzzle.version: unsupported puzzle version 15; this engine reads versions 1 to 10 and 14 for colors and regions and 11 to 13 for digits","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_version_13_request_about_run_clues_on_digits() {
        // Four by four with boxes and three givens. Two rows and a column
        // have run clues read against the even digits, which leave one of
        // the twelve boards the givens allow.
        const LINKED: &str = r#"{"op":"solve","puzzle":{"version":13,"title":"Even picture","width":4,"height":4,"givens":[[0,1],[2,4],[6,1]],"rules":{"boxes":{"width":2,"height":2},"groups":[],"shading":{"rows":[null,null,[1,1],[2]],"columns":[null,null,null,[2]],"digits":[2,4]}}}}"#;
        const DIGITS: &str = r#""digits":[[0,1],[1,2],[2,4],[3,3],[4,4],[5,3],[6,1],[7,2],[8,2],[9,1],[10,3],[11,4],[12,3],[13,4],[14,2],[15,1]]"#;
        let mut state = Exchange::new();
        assert_eq!(
            exchange(&mut state, LINKED.as_bytes()),
            format!(r#"{{"solutions":[{{"colors":[],{DIGITS},"edges":[]}}],"status":"unique"}}"#)
        );
        let check = |answer: &str, puzzle: &str| {
            puzzle
                .replace(r#""op":"solve""#, r#""op":"check""#)
                .replacen('{', &format!(r#"{{"answer":{answer},"#), 1)
        };
        let plain = format!(r#"{{"colors":[],{DIGITS},"edges":[]}}"#);
        let shaded = format!(r#"{{"colors":[],{DIGITS},"edges":[],"shaded":[8,11,14,15]}}"#);
        assert_eq!(
            exchange(&mut state, check(&plain, LINKED).as_bytes()),
            r#"{"status":"valid"}"#
        );
        assert_eq!(
            exchange(&mut state, check(&shaded, LINKED).as_bytes()),
            r#"{"message":"answer: unknown field \"shaded\"","status":"error"}"#
        );

        // Without the clue of the last column a second board is left, which
        // the full puzzle rejects by the line it breaks.
        let fewer = LINKED.replace(
            r#""columns":[null,null,null,[2]]"#,
            r#""columns":[null,null,null,null]"#,
        );
        let response = exchange(&mut state, fewer.as_bytes());
        assert!(response.ends_with(r#""status":"multiple"}"#), "{response}");
        assert!(response.contains(&plain), "{response}");
        let other = response
            .replace(&plain, "")
            .replace(r#"{"solutions":["#, "")
            .replace(r#"],"status":"multiple"}"#, "");
        let other = other.trim_matches(',');
        assert_eq!(
            exchange(&mut state, check(other, LINKED).as_bytes()),
            r#"{"message":"Column D has shaded runs of 1, 1. The clue calls for 2.","status":"invalid"}"#
        );

        // With no digits to decide it, the shading is part of the answer:
        // required there, and a second way of shading makes a second answer.
        let independent = LINKED.replace(r#""digits":[2,4]"#, r#""digits":null"#);
        let response = exchange(&mut state, independent.as_bytes());
        assert!(response.ends_with(r#""status":"multiple"}"#), "{response}");
        assert_eq!(response.matches(r#""shaded":["#).count(), 2, "{response}");
        assert_eq!(
            exchange(&mut state, check(&shaded, &independent).as_bytes()),
            r#"{"status":"valid"}"#
        );
        assert_eq!(
            exchange(&mut state, check(&plain, &independent).as_bytes()),
            r#"{"message":"answer: missing field \"shaded\"","status":"error"}"#
        );
        let unsorted = shaded.replace("[8,11,14,15]", "[11,8,14,15]");
        let response = exchange(&mut state, check(&unsorted, &independent).as_bytes());
        assert!(response.contains(r#""status":"error""#), "{response}");

        // No hint reads a run clue, so shading rules hints out. Without
        // shading a version 13 puzzle is a version 12 puzzle.
        let hint = |puzzle: &str| puzzle.replace(r#""op":"solve""#, r#""op":"hint","entries":[]"#);
        for puzzle in [LINKED, independent.as_str()] {
            assert_eq!(
                exchange(&mut state, hint(puzzle).as_bytes()),
                r#"{"message":"Hints are unavailable on grids with run clues.","status":"error"}"#
            );
        }
        let unshaded = LINKED.replace(
            r#""shading":{"rows":[null,null,[1,1],[2]],"columns":[null,null,null,[2]],"digits":[2,4]}"#,
            r#""shading":null"#,
        );
        let twelve = unshaded
            .replace(r#""version":13"#, r#""version":12"#)
            .replace(r#","shading":null"#, "");
        let response = exchange(&mut state, hint(&unshaded).as_bytes());
        assert!(response.contains(r#""status":"no-hint""#), "{response}");
        assert!(!response.contains("unavailable"), "{response}");
        assert_eq!(exchange(&mut state, hint(&twelve).as_bytes()), response);
        let response = exchange(&mut state, unshaded.as_bytes());
        assert!(response.ends_with(r#""status":"multiple"}"#), "{response}");
        assert_eq!(exchange(&mut state, twelve.as_bytes()), response);

        // The earlier versions have no such field.
        let earlier = LINKED.replace(r#""version":13"#, r#""version":12"#);
        assert_eq!(
            exchange(&mut state, earlier.as_bytes()),
            r#"{"message":"puzzle.rules: unknown field \"shading\"","status":"error"}"#
        );
    }

    #[test]
    fn answers_a_hint_request_about_a_digit_puzzle() {
        // Four by four with boxes. A1 can be 1 or 4, and 4 there forces D1
        // and B2 to be 1, which leaves row 3 without a cell for 1.
        const HINT: &[u8] = br#"{"op":"hint","puzzle":{"version":11,"title":"The other choice","width":4,"height":4,"givens":[[1,2],[2,3],[4,3],[8,2],[10,4]],"rules":{"boxes":{"width":2,"height":2}}},"entries":[]}"#;
        let mut state = Exchange::new();
        let response = exchange(&mut state, HINT);
        assert!(
            response.starts_with(r#"{"cell":0,"digit":1,"message":"A1 "#),
            "{response}"
        );
        assert!(
            response.ends_with(r#"","status":"hint","technique":"contradiction"}"#),
            "{response}"
        );
        for named in ["Suppose A1 held 4", "D1", "B2", "row 3", "A1 cannot be 4"] {
            assert!(response.contains(named), "{response}");
        }
        // A hint carries no answer.
        assert!(!response.contains("solutions"), "{response}");
        assert_eq!(exchange(&mut state, HINT), response);

        // With that digit entered the row of three gives the fourth, and
        // the entries may come in any order.
        let request = String::from_utf8_lossy(HINT);
        let entered = request.replace(r#""entries":[]"#, r#""entries":[[0,1]]"#);
        let response = exchange(&mut state, entered.as_bytes());
        assert!(
            response.starts_with(r#"{"cell":3,"digit":4,"#) && response.contains("naked-single"),
            "{response}"
        );
        let more = request.replace(r#""entries":[]"#, r#""entries":[[3,4],[0,1]]"#);
        let turned = request.replace(r#""entries":[]"#, r#""entries":[[0,1],[3,4]]"#);
        let response = exchange(&mut state, more.as_bytes());
        assert!(response.contains(r#""status":"hint""#), "{response}");
        assert_eq!(exchange(&mut state, turned.as_bytes()), response);

        // A digit beside itself, a digit that leaves no answer, and a
        // budget too small to tell each get their reason and no digit.
        for (entries, limit, reason) in [
            ("[[0,2]]", "", "conflict"),
            ("[[0,4]]", "", "impossible"),
            ("[]", r#""limit":1,"#, "limit"),
        ] {
            let sent = request
                .replace(r#""entries":[]"#, &format!(r#""entries":{entries}"#))
                .replacen('{', &format!("{{{limit}"), 1);
            let response = exchange(&mut state, sent.as_bytes());
            assert!(
                response.ends_with(&format!(r#""reason":"{reason}","status":"no-hint"}}"#)),
                "{response}"
            );
            assert!(!response.contains(r#""cell""#), "{response}");
        }
        let blank = request.replace("[[1,2],[2,3],[4,3],[8,2],[10,4]]", "[]");
        let response = exchange(&mut state, blank.as_bytes());
        assert!(
            response.ends_with(r#""reason":"stuck","status":"no-hint"}"#),
            "{response}"
        );

        // An entry on a given, one listed twice, a missing list, and a
        // puzzle of an earlier version are malformed requests.
        for (from, to) in [
            (r#""entries":[]"#, r#""entries":[[1,2]]"#),
            (r#""entries":[]"#, r#""entries":[[0,1],[0,1]]"#),
            (r#","entries":[]"#, ""),
            (r#""version":11"#, r#""version":10"#),
        ] {
            let response = exchange(&mut state, request.replace(from, to).as_bytes());
            assert!(response.contains(r#""status":"error""#), "{response}");
        }
        assert_eq!(
            exchange(
                &mut state,
                request
                    .replace(r#""entries":[]"#, r#""entries":[[16,1]]"#)
                    .as_bytes()
            ),
            r#"{"message":"entries[0][0]: cell 16 is outside the 4x4 grid, whose cell IDs run from 0 to 15","status":"error"}"#
        );
    }

    // Requests for the tests of written hints: a digit puzzle of the first
    // version and one of the last, a puzzle whose cells take tiles, and a
    // request for a hint from the engine.
    const FOUR_CORNERS: &str = r#"{"op":"solve","puzzle":{"version":11,"title":"Four corners","width":4,"height":4,"givens":[[1,2],[5,4],[6,1],[9,1],[10,2],[14,4]],"rules":{"boxes":{"width":2,"height":2}}}}"#;
    const EVEN_PICTURE: &str = r#"{"op":"solve","puzzle":{"version":13,"title":"Even picture","width":4,"height":4,"givens":[[0,1],[2,4],[6,1]],"rules":{"boxes":{"width":2,"height":2},"groups":[],"shading":{"rows":[null,null,[1,1],[2]],"columns":[null,null,null,[2]],"digits":[2,4]}}}}"#;
    const ONE_TILE: &str = r##"{"op":"solve","puzzle":{"version":10,"title":"","width":2,"height":1,"holes":[],"answerMode":"colors","colors":[],"edges":[],"relations":[],"areas":[],"differences":[],"shapes":[],"counts":[],"chains":[],"tileRuns":{"background":"#161820","inks":[{"id":1,"color":"#ffffff"}],"tiles":[{"id":"W","kind":"solid","ink":1}],"fixed":[],"rows":[[[1,"W"]]],"columns":[null,[]]},"rules":{"alternate":false,"regionSize":null,"regionShape":null,"runs":null}}}"##;
    const EXPLAIN: &str = r#"{"op":"hint","puzzle":{"version":11,"title":"The other choice","width":4,"height":4,"givens":[[1,2],[2,3],[4,3],[8,2],[10,4]],"rules":{"boxes":{"width":2,"height":2}}},"entries":[]}"#;

    /// Puts `hints`, a field with its comma, at the start of the puzzle of a
    /// request.
    fn with(request: &str, hints: &str) -> String {
        let puzzle = format!(r#""puzzle":{{{hints}"#);
        request.replacen(r#""puzzle":{"#, &puzzle, 1)
    }

    #[test]
    fn carries_written_hints_without_reading_them() {
        // Advice from the author, with white space, markup, an escape, a
        // character of four bytes, and a repeat. It may stand in a puzzle of
        // either family and of any version.
        const ADVICE: &str = concat!(
            r#""authorHints":["  Look at <b>A1</b> & \"B2\" "#,
            "\u{1F9E9}",
            r#".\n","Again.","Again."],"#
        );
        let mut state = Exchange::new();
        let solve = String::from_utf8_lossy(SOLVE);

        // Every operation answers as it does without the advice, at any
        // budget, and repeats none of it.
        for request in [&*solve, FOUR_CORNERS, EVEN_PICTURE, ONE_TILE, EXPLAIN] {
            for limit in ["", r#""limit":1,"#, r#""limit":3,"#] {
                let request = request.replacen('{', &format!("{{{limit}"), 1);
                let plain = exchange(&mut state, request.as_bytes());
                assert!(!plain.contains(r#""status":"error""#), "{plain}");
                let hinted = exchange(&mut state, with(&request, ADVICE).as_bytes());
                assert_eq!(hinted, plain, "{request}");
                for told in ["Look at", "Again", "authorHints"] {
                    assert!(!hinted.contains(told), "{hinted}");
                }
            }
        }
        assert_eq!(
            exchange(&mut state, with(ONE_TILE, ADVICE).as_bytes()),
            r#"{"solutions":[{"colors":[],"edges":[],"tiles":[[0,"W"],[1,"."]]}],"status":"unique"}"#
        );
        for request in [&*solve, FOUR_CORNERS, EVEN_PICTURE, ONE_TILE] {
            let solved = exchange(&mut state, request.as_bytes());
            let answer = solved
                .strip_prefix(r#"{"solutions":["#)
                .and_then(|rest| rest.strip_suffix(r#"],"status":"unique"}"#))
                .unwrap_or_else(|| panic!("{solved}"));
            let check = request
                .replace(r#""op":"solve""#, r#""op":"check""#)
                .replacen('{', &format!(r#"{{"answer":{answer},"#), 1);
            let hinted = exchange(&mut state, with(&check, ADVICE).as_bytes());
            assert_eq!(hinted, r#"{"status":"valid"}"#, "{check}");
            // An answer that leaves everything out is refused in the same
            // words.
            let empty = check.replace(answer, r#"{"colors":[],"edges":[]}"#);
            let plain = exchange(&mut state, empty.as_bytes());
            assert!(plain.contains(r#""status":"error""#), "{plain}");
            let hinted = exchange(&mut state, with(&empty, ADVICE).as_bytes());
            assert_eq!(hinted, plain, "{empty}");
        }
        // So is an answer that is complete and wrong.
        let wrong = solve
            .replace(r#""op":"solve""#, r#""op":"check""#)
            .replacen('{', r#"{"answer":{"colors":[[0,"yellow"]],"edges":[]},"#, 1);
        let plain = exchange(&mut state, wrong.as_bytes());
        assert!(plain.contains(r#""status":"invalid""#), "{plain}");
        let hinted = exchange(&mut state, with(&wrong, ADVICE).as_bytes());
        assert_eq!(hinted, plain);
    }

    #[test]
    fn refuses_malformed_written_hints_by_their_place() {
        let mut state = Exchange::new();
        let solve = String::from_utf8_lossy(SOLVE);
        // A malformed list makes the request an error that names the place
        // and leaves the words out.
        for (hints, message) in [
            (
                "[]",
                "puzzle.authorHints: expected 1 to 16 hints, found 0; a puzzle without hints \
                 leaves the field out",
            ),
            ("null", "puzzle.authorHints: expected an array, found null"),
            (
                r#"["Secret","Secret",7]"#,
                "puzzle.authorHints[2]: expected a string, found a number",
            ),
            (
                r#"["Secret"," \n\t"]"#,
                "puzzle.authorHints[1]: the hint is blank; a hint has at least one character \
                 that is not white space",
            ),
            (
                concat!(r#"["Secret","\"#, "ufeff", r"\", r#"u0085"]"#),
                "puzzle.authorHints[1]: the hint is blank; a hint has at least one character \
                 that is not white space",
            ),
            (
                r#"["Secret",""]"#,
                "puzzle.authorHints[1]: the hint is empty; a hint has at least one character \
                 that is not white space",
            ),
        ] {
            for request in [&*solve, FOUR_CORNERS, EVEN_PICTURE, ONE_TILE, EXPLAIN] {
                let hints = format!(r#""authorHints":{hints},"#);
                assert_eq!(
                    exchange(&mut state, with(request, &hints).as_bytes()),
                    format!(r#"{{"message":"{message}","status":"error"}}"#),
                    "{request}"
                );
            }
        }
        let long = format!(r#""authorHints":["{}"],"#, "\u{1F9E9}".repeat(501));
        assert_eq!(
            exchange(&mut state, with(FOUR_CORNERS, &long).as_bytes()),
            r#"{"message":"puzzle.authorHints[0]: the hint has 501 characters; the limit is 500","status":"error"}"#
        );
        let longest = format!(r#""authorHints":["{}"],"#, "\u{1F9E9}".repeat(500));
        assert_eq!(
            exchange(&mut state, with(FOUR_CORNERS, &longest).as_bytes()),
            exchange(&mut state, FOUR_CORNERS.as_bytes())
        );
        // Half of a surrogate pair is not text, and the field has one name.
        for hints in [r#""authorHints":["\ud800"],"#, r#""authorhints":["x"],"#] {
            let response = exchange(&mut state, with(EXPLAIN, hints).as_bytes());
            assert!(response.contains(r#""status":"error""#), "{response}");
        }
    }

    #[test]
    fn can_be_reused_and_releases_each_request() {
        let mut state = Exchange::new();
        let first = exchange(&mut state, SOLVE);
        for _ in 0..100 {
            assert_eq!(exchange(&mut state, SOLVE), first);
            assert_eq!(state.request.len(), 0);
        }
        assert!(exchange(&mut state, b"{").contains(r#""status":"error""#));
        assert_eq!(exchange(&mut state, SOLVE), first);
    }

    #[test]
    fn refuses_to_reserve_nothing_or_too_much() {
        let mut state = Exchange::new();
        assert!(state.alloc(0).is_null());
        assert!(state.alloc(MAX_REQUEST_BYTES + 1).is_null());
        assert!(!state.alloc(MAX_REQUEST_BYTES).is_null());
    }

    #[test]
    fn reports_a_run_without_a_request() {
        let mut state = Exchange::new();
        state.run(ptr::null(), 0);
        let response = String::from_utf8(state.response.clone()).expect("responses are UTF-8");
        assert!(response.contains(r#""status":"error""#), "{response}");
        assert!(response.contains("call alloc first"), "{response}");
    }

    /// A version 14 request for a board of `width` by `height` in the given
    /// answer mode, with the given run clues or `null`.
    fn large(op: &str, width: usize, height: usize, mode: &str, runs: &str) -> String {
        format!(
            r#"{{"op":"{op}","puzzle":{{"version":14,"title":"","width":{width},"height":{height},"holes":[],"answerMode":"{mode}","colors":[],"edges":[],"relations":[],"areas":[],"differences":[],"shapes":[],"counts":[],"chains":[],"tileRuns":null,"rules":{{"alternate":false,"regionSize":null,"regionShape":null,"runs":{runs}}}}}"#
        )
    }

    #[test]
    fn answers_a_version_14_request_about_a_large_board() {
        // The frame of twenty by fifteen: full first and last lines, and the
        // two ends of every line between them.
        let lines = |full: usize, count: usize| {
            let mut clues = vec!["[1,1]".to_owned(); count];
            clues[0] = format!("[{full}]");
            clues[count - 1] = format!("[{full}]");
            clues.join(",")
        };
        let runs = format!(
            r#"{{"ink":"blue","rows":[{}],"columns":[{}]}}"#,
            lines(20, 15),
            lines(15, 20)
        );
        let mut state = Exchange::new();
        let request = large("solve", 20, 15, "colors", &runs) + "}";
        let response = exchange(&mut state, request.as_bytes());
        assert!(response.ends_with(r#""status":"unique"}"#), "{response}");
        // Every cell of the first and last row is blue, and the cells
        // between the ends of the second row are yellow.
        for cell in [0, 19, 20, 39, 280, 299] {
            assert!(response.contains(&format!(r#"[{cell},"blue"]"#)), "{cell}");
        }
        for cell in [21, 38, 150, 278] {
            assert!(
                response.contains(&format!(r#"[{cell},"yellow"]"#)),
                "{cell}"
            );
        }
        // The answer goes back in a check request and is accepted.
        let answer = response
            .strip_prefix(r#"{"solutions":["#)
            .and_then(|rest| rest.strip_suffix(r#"],"status":"unique"}"#))
            .expect("one answer");
        let check = format!(
            r#"{},"answer":{answer}}}"#,
            large("check", 20, 15, "colors", &runs)
        );
        assert_eq!(
            exchange(&mut state, check.as_bytes()),
            r#"{"status":"valid"}"#
        );

        // The largest board, whose two answers name cells up to 624 and
        // sides up to the one between 623 and 624.
        let request = large("solve", 25, 25, "both", "null") + "}";
        let response = exchange(&mut state, request.as_bytes());
        assert!(response.ends_with(r#""status":"multiple"}"#), "{response}");
        assert_eq!(response.matches(r#"[624,""#).count(), 2);
        assert_eq!(response.matches("[623,624,").count(), 2);
        assert!(response.len() < MAX_REQUEST_BYTES / 2, "{}", response.len());

        // An older version keeps its limit, and no version reads a board of
        // twenty-six.
        let older = request.replace(r#""version":14"#, r#""version":10"#);
        assert_eq!(
            exchange(&mut state, older.as_bytes()),
            r#"{"message":"puzzle.width: expected a whole number from 1 to 8, found 25","status":"error"}"#
        );
        let wider = large("solve", 26, 25, "both", "null") + "}";
        assert_eq!(
            exchange(&mut state, wider.as_bytes()),
            r#"{"message":"puzzle.width: expected a whole number from 1 to 25, found 26","status":"error"}"#
        );
    }

    #[test]
    fn reports_a_mismatched_address_or_length() {
        let mut state = Exchange::new();
        for wrong_length in [false, true] {
            let address = state.alloc(SOLVE.len());
            state.request.copy_from_slice(SOLVE);
            if wrong_length {
                state.run(address, SOLVE.len() - 1);
            } else {
                state.run(ptr::null(), SOLVE.len());
            }
            let response = String::from_utf8(state.response.clone()).expect("responses are UTF-8");
            assert!(response.contains(r#""status":"error""#), "{response}");
            // The request was consumed, so a retry needs a new one.
            assert_eq!(state.request.len(), 0);
        }
    }

    #[test]
    fn a_second_alloc_replaces_the_first() {
        let mut state = Exchange::new();
        let earlier = state.alloc(SOLVE.len());
        state.alloc(SOLVE.len() * 2);
        assert_eq!(state.request.len(), SOLVE.len() * 2);
        state.run(earlier, SOLVE.len());
        let response = String::from_utf8(state.response.clone()).expect("responses are UTF-8");
        assert!(response.contains(r#""status":"error""#), "{response}");
    }

    #[test]
    fn exports_use_the_shared_exchange() {
        // The exports share one static, so this is the only test that calls
        // them.
        assert!(alloc(0).is_null());
        let response = run(ptr::null(), 0);
        assert!(!response.is_null());
        assert!(result_len() > 0);
    }
}
