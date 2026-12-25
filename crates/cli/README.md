# Command line

Checks and proves puzzles without a browser, tells what stands where in some answer, names rules
that can't hold together, says rules in plain words, and compares, offers or recognises them. It
also shows a rule as blocks and what fits into it. A [puzzle and its rules](../rules/FILE.md) are
one file.

```sh
cargo build --release -p logic-grids-cli
target/release/logic-grids read crates/engine/puzzles/campers.json
target/release/logic-grids say crates/engine/puzzles/campers.json
target/release/logic-grids offer crates/engine/puzzles/campers.json about.json
target/release/logic-grids build crates/engine/puzzles/campers.json rule.json
target/release/logic-grids fill crates/engine/puzzles/campers.json gap.json
target/release/logic-grids prove crates/engine/puzzles/campers.json --seconds 10
target/release/logic-grids possible crates/engine/puzzles/campers.json --seconds 10
target/release/logic-grids clash crates/engine/puzzles/campers.json --seconds 10
target/release/logic-grids check crates/engine/puzzles/campers.json answer.json
target/release/logic-grids compare crates/engine/puzzles/campers.json question.json
target/release/logic-grids recognise crates/engine/puzzles/campers.json rule.json
```

It prints one line of [JSON](../engine/README.md#as-json), and ends with 0 if there is an answer to
the question. It ends with 1 if the file has problems or nobody can tell, and with 2 if the question
made no sense. A mistake in the engine ends it with 101 and a message.

Without `--seconds` a proof can take forever. The command doesn't limit its memory, because the
system can do that better, for example with `ulimit` or a container.
