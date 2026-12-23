//! Lets the caller stop long work.
use crate::walk::{Halt, Result};
use std::cell::Cell;

/// The caller is asked again after this many steps. A step looks at one piece of a rule.
const EVERY: u32 = 256;

/// Counts steps, and asks the caller now and then whether to go on. Once stopped, it stays so.
pub struct Watch<'a> {
    stop: &'a dyn Fn() -> bool,
    left: Cell<u32>,
    stopped: Cell<bool>,
}

impl<'a> Watch<'a> {
    #[must_use]
    pub fn new(stop: &'a dyn Fn() -> bool) -> Self {
        Self {
            stop,
            left: Cell::new(0),
            stopped: Cell::new(false),
        }
    }

    /// # Errors
    /// When the caller wants to stop.
    pub fn step(&self) -> Result<()> {
        if self.left.get() > 0 && !self.stopped.get() {
            self.left.set(self.left.get() - 1);
            return Ok(());
        }
        self.left.set(EVERY);
        if self.stopped.get() || (self.stop)() {
            self.stopped.set(true);
            return Err(Halt::Stopped);
        }
        Ok(())
    }
}
