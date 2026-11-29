import assert from "node:assert/strict";
import test from "node:test";
import { starter } from "../src/ai/coaching.ts";
import { learnFromGame, skillScore } from "../src/ai/progression.ts";
import { games } from "../src/game/catalog.ts";

test("both seats learn from the winning side only after a game finishes", () => {
  const rules = games.tictactoe;
  const moves = [4, 0, 1, 2, 7];
  const positions = [rules.start(42)];
  for (const move of moves) positions.push(rules.apply(positions.at(-1)!, move));
  assert.equal(learnFromGame("tictactoe", positions.slice(0, -1), moves.slice(0, -1), 0, starter).updates, 0);
  const winner = learnFromGame("tictactoe", positions, moves, 0, starter);
  const loser = learnFromGame("tictactoe", positions, moves, 1, starter);
  assert.ok(winner.updates > 0);
  assert.deepEqual(loser, winner);
});

test("skill score starts at zero and is deterministic for the same trained bot", () => {
  assert.equal(skillScore(starter), 0);
  const trained = [2, 7] as const;
  const score = skillScore(trained);
  assert.ok(score > 0 && score <= 100);
  assert.equal(skillScore(trained), score);
});
