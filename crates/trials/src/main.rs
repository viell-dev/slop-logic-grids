//! Runs the long tests. The README says how.
use logic_grids_engine::json;
use logic_grids_trials::{boards, every, judge, speed, within};
use std::collections::BTreeMap;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::process::ExitCode;
use std::time::{Duration, Instant};

const USAGE: &str = "Usage:
  trials every [seconds] [first seed]            compares with trying every answer
  trials judge [seconds] [first seed] [solver]   compares with a solver of MiniZinc
  trials speed [seconds for each] [part of a name]
  trials possible [seconds for each] [part of a name]
  trials lines [count] [first seed]              prints random puzzles with what the engine says
  trials list                                    prints those that are kept in files, the same way";

fn main() -> ExitCode {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let args: Vec<_> = args.iter().map(String::as_str).collect();
    let number = |k: usize, otherwise: u64| match args.get(k) {
        Some(text) => text.parse().ok(),
        None => Some(otherwise),
    };
    let Some((amount, first)) = number(1, 60).zip(match args.first() {
        Some(&("speed" | "possible")) => Some(0),
        _ => number(2, 1),
    }) else {
        eprintln!("{USAGE}");
        return ExitCode::FAILURE;
    };
    let wrong = match args.first() {
        Some(&"every") => run(amount, first, |seed, tell, _| {
            tell(&format!("{:?}", every::compare(seed)?));
            Ok(())
        }),
        Some(&"judge") => {
            let solver = args.get(3).unwrap_or(&"cp-sat");
            run(amount, first, |seed, tell, stop| {
                judge::narrow(seed, solver, stop, tell)
            })
        }
        Some(&"speed") => speed::run(amount, args.get(2).unwrap_or(&"")),
        Some(&"possible") => {
            speed::run_possible(amount, args.get(2).unwrap_or(&""));
            0
        }
        Some(&"lines") => {
            print_lines(amount, first);
            0
        }
        Some(&"list") => {
            speed::print_all();
            0
        }
        _ => {
            eprintln!("{USAGE}");
            return ExitCode::FAILURE;
        }
    };
    if wrong > 0 {
        ExitCode::FAILURE
    } else {
        ExitCode::SUCCESS
    }
}

/// Prints puzzles for a comparison with another build of the engine. Every line holds one, and what
/// this build says about it. Those that take longer than a few seconds are left out.
fn print_lines(count: u64, first: u64) {
    for seed in first..first + count {
        let puzzle = match seed % 3 {
            0 => boards::random_puzzle(seed),
            1 => boards::planted_puzzle(seed, &boards::TINY).0,
            _ => boards::planted_puzzle(seed, &boards::ORDINARY).0,
        };
        let said = json::prove(&puzzle.to_string(), &within(5));
        if said["verdict"] == "stopped" {
            continue;
        }
        println!("{{\"puzzle\":{puzzle},\"said\":{said}}}");
    }
}

/// How often something happened, and the seed that took longest.
#[derive(Default)]
struct Told {
    counts: BTreeMap<String, usize>,
    wrong: usize,
    slowest: (Duration, u64),
}

type Tell<'a> = &'a mut dyn FnMut(&str);
type Stop<'a> = &'a dyn Fn() -> bool;

/// Tries one seed after another on every processor until the time is up. Gives the number of seeds
/// that went wrong.
fn run(
    seconds: u64,
    first: u64,
    one: impl Fn(u64, Tell, Stop) -> Result<(), String> + Sync,
) -> usize {
    let until = Instant::now() + Duration::from_secs(seconds);
    let stop = || Instant::now() > until;
    let threads = std::thread::available_parallelism().map_or(1, usize::from);
    let work = |own: usize| {
        let mut told = Told::default();
        for seed in (first + own as u64..).step_by(threads) {
            if stop() {
                break;
            }
            let start = Instant::now();
            let counts = &mut told.counts;
            let mut tell = |what: &str| *counts.entry(what.into()).or_default() += 1;
            // The engine panics when it finds a mistake in itself. The other seeds go on.
            let result = catch_unwind(AssertUnwindSafe(|| one(seed, &mut tell, &stop)));
            if let Ok(Err(text)) = &result {
                println!("{seed}: {text}");
            }
            if !matches!(result, Ok(Ok(()))) {
                println!("{seed} went wrong");
                told.wrong += 1;
            }
            told.slowest = told.slowest.max((start.elapsed(), seed));
        }
        told
    };
    let all = std::thread::scope(|scope| {
        let threads: Vec<_> = (0..threads)
            .map(|own| scope.spawn(move || work(own)))
            .collect();
        let all = threads
            .into_iter()
            .map(|one| one.join().expect("panics are caught"));
        all.collect::<Vec<_>>()
    });
    let mut counts = BTreeMap::<String, usize>::new();
    for (what, count) in all.iter().flat_map(|one| &one.counts) {
        *counts.entry(what.clone()).or_default() += count;
    }
    for (what, count) in counts {
        println!("{count:>8} {what}");
    }
    let wrong = all.iter().map(|one| one.wrong).sum();
    println!("{wrong:>8} wrong");
    if let Some((time, seed)) = all.iter().map(|one| one.slowest).max() {
        println!("Seed {seed} took longest, {} ms.", time.as_millis());
    }
    wrong
}
