//! An interruption throws through the Wasm stack. The host always discards
//! the instance, so this needs neither unwinding nor allocation during OOM.
use std::alloc::{GlobalAlloc, Layout, System};

#[link(wasm_import_module = "env")]
unsafe extern "C" {
    fn check_time();
    fn exhausted() -> !;
    fn found(ptr: *const u8, len: usize, ints: *const i32, n: usize);
}

pub fn poll() {
    unsafe { check_time() }
}

#[global_allocator]
static HEAP: Heap = Heap;
struct Heap;

// SAFETY: layouts, pointers and alignment pass through unchanged to System.
// A failed allocation alone signals a memory stop. Panics still trap.
unsafe impl GlobalAlloc for Heap {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        // Also cover allocations inside the SAT dependency, including
        // a long chain of propagations between two search callbacks.
        thread_local! { static REMAINING: std::cell::Cell<usize> = const { std::cell::Cell::new(0) }; }
        REMAINING.with(|budget| {
            if budget.get() <= layout.size() {
                poll();
                budget.set(1024 * 1024);
            } else {
                budget.set(budget.get() - layout.size());
            }
        });
        let p = unsafe { System.alloc(layout) };
        if p.is_null() {
            unsafe { exhausted() }
        }
        p
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn reserve(n: usize) -> *mut i32 {
    vec![0i32; n].leak().as_mut_ptr()
}

/// # Safety
/// The host must pass the filled buffer returned by reserve with its original length.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn search(ptr: *const i32, n: usize) {
    let words = unsafe { std::slice::from_raw_parts(ptr, n) };
    let model = crate::model::Reader(words).model();
    super::solve(&model, |bits, ints| unsafe {
        found(bits.as_ptr(), bits.len(), ints.as_ptr(), ints.len());
    });
}
