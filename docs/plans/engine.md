# The engine

The engine reads a puzzle with its rules, checks answers, and proves how many answers there are.
What it can say about rules is in the [plan for Prototype 24](./prototype-24.md). This page is about
how it is put together. **Read it before adding code to the engine or using it somewhere.**

## Decided by the owner

On 23 December 2026:

- The engine stands on its own. The website uses it in the browser, but it can also be used without
  the website, for example as a Rust library.
- It is made of several crates, which are Rust's packages. The agents decide how to divide them, and
  write down how and why.
- No crate or package is published while the project makes prototypes. That is considered when it
  works towards a stable release. Until then every crate has `publish = false` and every npm package
  `"private": true`.

## All of it is Rust

A browser, a server, a command line and a program in another language can all run the same Rust
code. A part in TypeScript would tie each of them to JavaScript. TypeScript is only for what the
website needs to call the engine: loading it, its types, and the worker around it.

The first version of the rules was written in TypeScript
([#267](https://github.com/viell-dev/slop-logic-grids/pull/267), never merged). It helps with
testing the Rust version, and is then deleted.

## The crates

They live in `crates/`, in one Cargo workspace.

| Crate    | What it does                                                                                                                      | Uses                 | Why it is separate                                                                                     |
| -------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| `solver` | Finds up to two answers to a list of plain conditions on yes-or-no values and numbers                                             | BatSat               | It knows nothing about puzzles, so it is useful alone. Another solver can take its place               |
| `rules`  | Reads a puzzle and says what is wrong with it. Holds the grids, the pieces of rules and what they mean, and the checker           |                      | It needs no solver. That is enough to check a file or to show messages while an author builds a rule   |
| `engine` | Turns rules into conditions, asks the solver, and lets the checker confirm each answer. Gives the verdict, and compares two rules | `rules` and `solver` | This is what most programs use. It offers what they need from `rules` too, so they depend on one crate |
| `wasm`   | Wrapper: the engine for a browser                                                                                                 | `engine`             | A browser needs its own way to pass text and to run out of memory                                      |
| `cli`    | Wrapper: a command that checks and proves files                                                                                   | `engine`             | It shows that the engine works without a browser, and test machines need it                            |
| `trials` | Tries the engine on puzzles that a program makes up, and measures its speed. Only for tests                                       | `engine`             | The long tests need a program that writes random rules, and nobody who uses the engine should get that |

An `ffi` crate, with functions that C and most other languages can call, has its place next to
`wasm` and `cli`. It is written when something needs it.

In `packages/`, [`engine`](../../packages/engine/README.md) is the npm package that the website will
use. It builds the WebAssembly file, and holds its types and the worker.

**Something becomes its own crate** when somebody could use it without the rest, or when it brings
something that the others shouldn't have to carry, such as a dependency or `unsafe` code. Otherwise
it is a module. The grids are a module of `rules`, because reading a rule, checking it and the grid
need each other.

## Wrappers, not features

The three crates in the middle contain nothing that belongs to a browser, a command line or C. They
don't ask what they are compiled for. A wrapper adds that, and contains no logic of its own.

- Cargo joins the features of a crate across a whole build. If one part of a program switched on a
  `wasm` feature, every part would get it.
- Some things exist once per program, such as how memory is handed out and what happens after a
  crash. Only the wrapper that becomes the program may decide them. A library that decides them
  takes the choice away from whoever uses it.
- `unsafe` code, which the compiler can't check, is only needed where text crosses into another
  language. It stays in the wrappers.

A feature is right for an optional addition that harms nobody when it is on, such as searching with
several threads.

## What everyone who calls it can rely on

1. **The caller says when to stop.** The engine asks often, and then returns "stopped" together with
   what it has. It reads no clock and never ends the program. A browser has no clock that plain Rust
   can read, and a server may want to stop for other reasons than time.
2. **Memory has a limit too.** Rust ends the whole program when memory runs out, and a library can't
   prevent that. So the caller also stops it when it uses too much. In a browser, the limit of the
   WebAssembly memory is the second line of defence. On a server, run the engine in a process of its
   own, and let the system limit it.
3. **Stopping is never a verdict.** "Couldn't tell" says why.
4. **A mistake in the engine doesn't take its caller down.** Rust reports such a mistake with a
   panic. Each wrapper turns it into an error in the way its side expects.
5. **The same few calls everywhere:** read, check, prove, and later compare. A puzzle goes in as the
   text of its file. Verdicts and messages come out as data that names the rule, the piece and the
   place. Rust programs get types. The module `json` in `engine` puts them into JSON, and every
   wrapper passes that on, so all of them say the same.

## Tests

Each crate tests what it promises, in Rust, without a browser. The
[plan](./prototype-24.md#how-we-know-that-it-is-right) lists how. The wrappers only test the
crossing: text in and out, stopping, running out of memory, and a crash. The WebAssembly build and
the ordinary build must give the same results for the same files.
