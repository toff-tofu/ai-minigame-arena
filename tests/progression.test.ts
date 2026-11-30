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

test("tier training caps progress and total weight movement for each completed game", async () => {
  const { trainTier } = await import("../src/ai/progression.ts");
  const { tierFor, searchTier } = await import("../src/ai/game-policy.ts");
  const rules = games.tictactoe;
  const moves = [4, 0, 1, 2, 7];
  const positions = [rules.start(42)];
  for (const move of moves) positions.push(rules.apply(positions.at(-1)!, move));
  const promoted = trainTier("tictactoe", positions, moves, 0, starter, 99);
  assert.equal(promoted.points, 100);
  assert.equal(tierFor(promoted.points), 2);
  assert.equal(promoted.weights[1], 0);
  const advanced = trainTier("tictactoe", positions, moves, 0, promoted.weights, 999);
  assert.equal(advanced.points, 1000);
  assert.equal(tierFor(advanced.points), 10);
  assert.equal(advanced.weights.length, 10);
  assert.ok(advanced.weights.reduce((sum, value, i) => sum + Math.abs(value - (promoted.weights[i] ?? 0)), 0) <= 0.040000001);
  assert.equal(trainTier("tictactoe", positions, moves, 0, advanced.weights, 1000).points, 1000);
  const search = searchTier("tictactoe", positions[4], [2, 7], 900, 42, 4);
  let result = search.next();
  while (!result.done) result = search.next();
  assert.equal(result.value, 7);
});

test("model feedback names changed weights and keeps their direction", async () => {
  const { describeWeightChanges } = await import("../src/ai/game-policy.ts");
  assert.deepEqual(describeWeightChanges([0, 0], [0.04, 0]), [{ label: "Your position", delta: 0.04 }]);
  assert.deepEqual(describeWeightChanges([0, 0], [0, -0.03]), [{ label: "Opponent threat penalty", delta: -0.03 }]);
  assert.deepEqual(describeWeightChanges([0, 0], [0, 0, 0]), []);
});

test("benchmarks use distinct playable openings and test the bot in both seats", async () => {
  const { benchmarkOpenings, benchmarkGame, skillReport } = await import("../src/ai/progression.ts");
  const { playableGames } = await import("../src/game/catalog.ts");
  for (const game of playableGames) {
    const openings = benchmarkOpenings(game);
    assert.equal(openings.length, 6);
    assert.ok(openings.every(({ position }) => position.outcome === "playing"));
    assert.equal(new Set(openings.map(({ position }) => JSON.stringify(position))).size, openings.length);
    assert.deepEqual(benchmarkOpenings(game), openings);
    const results = benchmarkGame(game, starter);
    assert.deepEqual(results.map(({ wins, draws, losses }) => wins + draws + losses), [6, 6]);
  }
  const report = skillReport(starter);
  assert.equal(report.score, 0);
  assert.ok(report.first >= 0 && report.first <= 100 && report.second >= 0 && report.second <= 100);
});

test("higher tiers block a Four in a Row threat that one-ply search misses", async () => {
  const { searchTier } = await import("../src/ai/game-policy.ts");
  const rules = games.fourWide;
  const position = [41, 35, 40, 36, 34, 37].reduce(
    (state, move) => rules.apply(state, move), rules.start(0));
  function choose(points: number) {
    const search = searchTier("fourWide", position, [3, 1], points, 1, 0);
    let step = search.next();
    while (!step.done) step = search.next();
    return step.value;
  }
  assert.notEqual(choose(0), 38);
  assert.equal(choose(100), 38);
  assert.equal(choose(900), 38);
});
