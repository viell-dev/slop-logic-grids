/** Only one tab at a time writes a game. */
import { expect, test } from "vitest";
import { claimGame } from "./keptGame";

test("a game that another tab lets go of a moment later can be opened, and any other can't", async () => {
  const first = await claimGame("a game");
  expect(first).toBeTypeOf("function");
  expect(await claimGame("a game")).toBeNull();
  setTimeout(first!, 100);
  const next = await claimGame("a game");
  expect(next).toBeTypeOf("function");
  next!();
});
