//! The engine as WebAssembly. Text goes in and out as UTF-8. The package `packages/engine` is the
//! other side of it.
#[cfg(target_arch = "wasm32")]
mod calls;
