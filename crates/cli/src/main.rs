//! Checks, proves and compares from the command line. The answer is a line of JSON.
use logic_grids_engine::json;
use std::fs::read_to_string;
use std::process::ExitCode;
use std::time::{Duration, Instant};

const USAGE: &str = "\
Usage:
  logic-grids read <puzzle>                   Tells what is wrong with a file
  logic-grids say <puzzle>                    Says its rules in plain words
  logic-grids offer <puzzle> <question>       Lists ready-made rules that can be about something
  logic-grids build <puzzle> <question>       Shows a rule as blocks with gaps
  logic-grids fill <puzzle> <question>        Lists what fits into a gap
  logic-grids prove <puzzle>                  Tells how many answers a puzzle has
  logic-grids possible <puzzle>               Tells what each place holds in some answer
  logic-grids clash <puzzle>                  Names rules that can't hold together
  logic-grids check <puzzle> <answer>         Tells whether an answer is right
  logic-grids compare <puzzle> <question>     Tells whether two rules mean the same
  logic-grids recognise <puzzle> <question>   Looks for a ready-made rule that means the same as one

  --seconds <number>   Stop after so long. Without it, a proof can take forever

Ends with 0 if there is an answer to the question, with 1 if the file has problems or nobody can
tell, and with 2 if it couldn't be asked.";

fn main() -> ExitCode {
    match run(std::env::args().skip(1)) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(text) => {
            eprintln!("{text}");
            ExitCode::from(2)
        }
    }
}

/// Gives whether the question was answered.
fn run(mut args: impl Iterator<Item = String>) -> Result<bool, String> {
    let mut words = vec![];
    let mut until = None;
    while let Some(word) = args.next() {
        if word == "--seconds" {
            let time = args.next().and_then(|text| text.parse().ok());
            let time = time.and_then(|seconds| Duration::try_from_secs_f64(seconds).ok());
            let end = time.and_then(|time| Instant::now().checked_add(time));
            until = Some(end.ok_or("--seconds needs a number.")?);
        } else {
            words.push(word);
        }
    }
    let open = |path: &str| read_to_string(path).map_err(|error| format!("{path}: {error}"));
    let stop = || until.is_some_and(|until| Instant::now() >= until);
    let words: Vec<_> = words.iter().map(String::as_str).collect();
    let said = match words[..] {
        ["read", puzzle] => json::read(&open(puzzle)?),
        ["say", puzzle] => json::say(&open(puzzle)?),
        ["offer", puzzle, question] => json::offer(&open(puzzle)?, &open(question)?, &stop),
        ["build", puzzle, question] => json::build(&open(puzzle)?, &open(question)?),
        ["fill", puzzle, question] => json::fill(&open(puzzle)?, &open(question)?),
        ["prove", puzzle] => json::prove(&open(puzzle)?, &stop),
        ["possible", puzzle] => json::possible(&open(puzzle)?, &stop, &mut |_| {}),
        ["clash", puzzle] => json::clash(&open(puzzle)?, &stop),
        ["check", puzzle, answer] => json::check(&open(puzzle)?, &open(answer)?, &stop),
        ["compare", puzzle, question] => json::compare(&open(puzzle)?, &open(question)?, &stop),
        ["recognise", puzzle, question] => json::recognise(&open(puzzle)?, &open(question)?, &stop),
        _ => return Err(USAGE.into()),
    };
    println!("{said}");
    let problems = said["problems"].as_array();
    let unknown = said["verdict"] == "stopped" || said["verdict"] == "cannot say";
    Ok(!unknown && problems.is_none_or(Vec::is_empty))
}
