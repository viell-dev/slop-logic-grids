# WebAssembly

The engine for a browser, or for anything else that runs WebAssembly. JavaScript uses it through
[`packages/engine`](../../packages/engine/README.md), which is the other side of what is described
here.

Text crosses as UTF-8. The other side calls `room` with the size of a text, writes the text there,
and passes the place and the size to a call. Each room is used once.

| The engine offers | What it does                                                              |
| ----------------- | ------------------------------------------------------------------------- |
| `room`            | Makes room for a text                                                     |
| `read`            | Says what is wrong with a puzzle                                          |
| `say`             | Says the rules of a puzzle in plain words                                 |
| `offer`           | Lists ready-made rules. Takes a puzzle, and then a question               |
| `build`           | Shows a rule as blocks. Takes a puzzle, and then a question               |
| `fill`            | Lists what fits into a gap of a rule. Takes a puzzle, and then a question |
| `check`           | Says whether an answer is right. Takes a puzzle, and then an answer       |
| `prove`           | Says how many answers a puzzle has                                        |
| `possible`        | Says what stands on each place in some answer                             |
| `clash`           | Names rules that can't hold together, if a puzzle has no answer           |
| `compare`         | Says whether two rules mean the same. Takes a puzzle, and then a question |

| It needs from `env` | What for                                                                               |
| ------------------- | -------------------------------------------------------------------------------------- |
| `stop`              | It asks often. Anything but 0 stops it, for example when time or memory is running out |
| `told`              | Takes [what the call says](../engine/README.md#as-json), before the call comes back    |
| `listens`           | `possible` asks it whenever it knows more. Anything but 0 asks for a report            |
| `so_far`            | Takes such a report: the `layers` as they are known by then                            |
| `failed`            | Hears about a mistake in the engine, as text                                           |
| `out_of_memory`     | Hears that no memory is left                                                           |

The last two must throw. Then the instance can't be used again, because it stopped in the middle of
something. It never has more than one gigabyte.
