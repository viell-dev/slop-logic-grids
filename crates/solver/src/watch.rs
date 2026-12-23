//! Asks the caller now and then whether to go on. Whoever does long work counts its steps here and
//! passes [`Stopped`] on, so that nothing half done is ever taken for a result.
use std::cell::Cell;

/// The caller wants to stop.
#[derive(Clone, Copy, Debug)]
pub struct Stopped;

pub struct Watch<'a> {
    stop: &'a dyn Fn() -> bool,
    every: u32,
    left: Cell<u32>,
    stopped: Cell<bool>,
}

impl<'a> Watch<'a> {
    /// Asks after about `every` steps. A step is what takes some nanoseconds.
    pub fn new(stop: &'a dyn Fn() -> bool, every: u32) -> Self {
        Self {
            stop,
            every,
            left: Cell::new(0),
            stopped: Cell::new(false),
        }
    }

    #[inline]
    pub fn step(&self) -> Result<(), Stopped> {
        self.steps(1)
    }

    #[inline]
    pub fn steps(&self, n: u32) -> Result<(), Stopped> {
        if let Some(left) = self.left.get().checked_sub(n) {
            self.left.set(left);
            return Ok(());
        }
        self.ask()
    }

    #[cold]
    fn ask(&self) -> Result<(), Stopped> {
        if self.stopped.get() || (self.stop)() {
            // Nothing is left from here on, so every later step stops as well.
            self.left.set(0);
            self.stopped.set(true);
            return Err(Stopped);
        }
        self.left.set(self.every);
        Ok(())
    }

    /// Whether anyone has been told to stop.
    pub fn check(&self) -> Result<(), Stopped> {
        if self.stopped.get() {
            Err(Stopped)
        } else {
            Ok(())
        }
    }
}
