#![expect(unsafe_code, reason = "text has to cross into another language")]
use logic_grids_engine::json;
use std::alloc::{GlobalAlloc, Layout, System};
use std::panic;

// What the other side has to offer.
#[link(wasm_import_module = "env")]
unsafe extern "C" {
    /// Whether to stop, if it isn't 0. It is asked often.
    safe fn stop() -> i32;
    /// Takes what a call has to say. The text is gone when the call ends.
    fn told(text: *const u8, size: usize);
    /// Whether to tell what is known by now, if it isn't 0. It is asked whenever there is more.
    safe fn listens() -> i32;
    /// Takes what is known by now. The text is gone when this comes back.
    fn so_far(text: *const u8, size: usize);
    /// Hears about a mistake in the engine. This must not come back, and nothing in here can be
    /// used again.
    fn failed(text: *const u8, size: usize) -> !;
    /// There is no memory left. The same goes for this.
    safe fn out_of_memory() -> !;
}

struct Heap;
#[global_allocator]
static HEAP: Heap = Heap;

// SAFETY: everything is passed on as it is.
unsafe impl GlobalAlloc for Heap {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let found = unsafe { System.alloc(layout) };
        if found.is_null() {
            out_of_memory();
        }
        found
    }
    unsafe fn dealloc(&self, place: *mut u8, layout: Layout) {
        unsafe { System.dealloc(place, layout) }
    }
}

/// Makes room for a text that goes into a call.
#[unsafe(no_mangle)]
extern "C" fn room(size: usize) -> *mut u8 {
    let bytes: Box<[u8]> = vec![0; size].into();
    Box::into_raw(bytes).cast()
}

/// Takes a text out of its room.
///
/// # Safety
/// `room` made the room, for just this size, and nothing took it since.
unsafe fn text(place: *mut u8, size: usize) -> String {
    let bytes = unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(place, size)) };
    String::from_utf8(bytes.into_vec()).expect("text comes in as UTF-8")
}

fn tell(answer: impl FnOnce(&dyn Fn() -> bool) -> String) {
    panic::set_hook(Box::new(|mistake| {
        let text = mistake.to_string();
        // SAFETY: the text is there for as long as the other side reads it.
        unsafe { failed(text.as_ptr(), text.len()) }
    }));
    let said = answer(&|| stop() != 0);
    // SAFETY: the same.
    unsafe { told(said.as_ptr(), said.len()) }
}

/// # Safety
/// The text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn read(file: *mut u8, size: usize) {
    tell(|_| json::read(&unsafe { text(file, size) }).to_string());
}
/// # Safety
/// The text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn say(file: *mut u8, size: usize) {
    tell(|_| json::say(&unsafe { text(file, size) }).to_string());
}
/// # Safety
/// Each text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn check(file: *mut u8, size: usize, answer: *mut u8, answer_size: usize) {
    tell(|stop| {
        let [file, answer] = unsafe { [text(file, size), text(answer, answer_size)] };
        json::check(&file, &answer, stop).to_string()
    });
}
/// # Safety
/// Each text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn compare(file: *mut u8, size: usize, question: *mut u8, question_size: usize) {
    tell(|stop| {
        let [file, question] = unsafe { [text(file, size), text(question, question_size)] };
        json::compare(&file, &question, stop).to_string()
    });
}
/// # Safety
/// Each text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn recognise(
    file: *mut u8,
    size: usize,
    question: *mut u8,
    question_size: usize,
) {
    tell(|stop| {
        let [file, question] = unsafe { [text(file, size), text(question, question_size)] };
        json::recognise(&file, &question, stop).to_string()
    });
}
/// # Safety
/// Each text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn offer(file: *mut u8, size: usize, question: *mut u8, question_size: usize) {
    tell(|stop| {
        let [file, question] = unsafe { [text(file, size), text(question, question_size)] };
        json::offer(&file, &question, stop).to_string()
    });
}
/// # Safety
/// Each text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn build(file: *mut u8, size: usize, question: *mut u8, question_size: usize) {
    tell(|_| {
        let [file, question] = unsafe { [text(file, size), text(question, question_size)] };
        json::build(&file, &question).to_string()
    });
}
/// # Safety
/// Each text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn fill(file: *mut u8, size: usize, question: *mut u8, question_size: usize) {
    tell(|_| {
        let [file, question] = unsafe { [text(file, size), text(question, question_size)] };
        json::fill(&file, &question).to_string()
    });
}
/// # Safety
/// The text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn prove(file: *mut u8, size: usize) {
    tell(|stop| json::prove(&unsafe { text(file, size) }, stop).to_string());
}
/// # Safety
/// The text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn possible(file: *mut u8, size: usize) {
    tell(|stop| {
        let file = unsafe { text(file, size) };
        let said = json::possible(&file, stop, &mut |known| {
            if listens() != 0 {
                let known = known().to_string();
                // SAFETY: the text is there until this comes back.
                unsafe { so_far(known.as_ptr(), known.len()) }
            }
        });
        said.to_string()
    });
}
/// # Safety
/// The text is in a room of just this size, and is used once.
#[unsafe(no_mangle)]
unsafe extern "C" fn clash(file: *mut u8, size: usize) {
    tell(|stop| json::clash(&unsafe { text(file, size) }, stop).to_string());
}
