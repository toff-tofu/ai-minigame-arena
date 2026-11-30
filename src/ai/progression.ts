import { games, playableGames, type GameId, type Position, type Seat } from "../game/catalog.ts";
import { searchGame, searchTier, teachGame, tierFeatures, tierFor } from "./game-policy.ts";
import { starter, type Weights } from "./coaching.ts";

export function learnFromGame(
  game: GameId, positions: readonly Position[], moves: readonly number[], seat: Seat, weights: Weights,
): { weights: Weights; updates: number } {
  const outcome = positions.at(-1)?.outcome;
  if (outcome === undefined || outcome === "playing") return { weights, updates: 0 };
  const exampleSeat = outcome === "draw" ? seat : outcome;
  let updates = 0;
  let learned = weights;
  for (const [index, move] of moves.entries()) {
    const position = positions[index];
    if (position.active !== exampleSeat) continue;
    const next = teachGame(game, position, move, learned);
    if (next !== learned) updates++;
    learned = next;
  }
  return { weights: learned, updates };
}

const openingSeeds = [17, 113, 819, 2801, 4919, 10459];

export function benchmarkOpenings(game: GameId) {
  const rules = games[game];
  const seen = new Set<string>();
  return openingSeeds.map((seed, index) => {
    let random = seed;
    for (let attempt = 0; attempt < 1000; attempt++) {
      let position = rules.start(seed);
      const plies = index === 0 ? 0 : 1 + index;
      for (let i = 0; i < plies && position.outcome === "playing"; i++) {
        random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
        const legal = rules.legal(position);
        position = rules.apply(position, legal[Math.floor(random / 2 ** 32 * legal.length)]);
      }
      const key = `${position.active}:${position.cells.join(",")}`;
      if (position.outcome === "playing" && !seen.has(key)) {
        seen.add(key);
        return { seed, position, plies, opponent: index < 2 ? starter : [2, 7] as Weights };
      }
    }
    throw new Error(`Could not generate a distinct benchmark opening for ${game}.`);
  });
}

const openings = new Map(playableGames.map((game) => [game, benchmarkOpenings(game)]));

export function benchmarkGame(game: GameId, weights: Weights, points = 0) {
  const rules = games[game];
  const starts = openings.get(game) ?? benchmarkOpenings(game);
  const results = [{ wins: 0, draws: 0, losses: 0 }, { wins: 0, draws: 0, losses: 0 }];
  for (const { seed, position: opening, plies, opponent } of starts) {
    for (const seat of [0, 1] as const) {
      let position = opening;
      for (let turn = plies; position.outcome === "playing"; turn++) {
        const search = position.active === seat
          ? searchTier(game, position, weights, points, seed, turn)
          : searchGame(game, position, opponent, seed, turn);
        let next = search.next();
        while (!next.done) next = search.next();
        position = rules.apply(position, next.value);
      }
      const result = results[seat];
      if (position.outcome === seat) result.wins++;
      else if (position.outcome === "draw") result.draws++;
      else result.losses++;
    }
  }
  return results;
}

export function benchmarkSkill(weights: Weights, points = 0) {
  const scores = [0, 0];
  for (const game of playableGames) {
    for (const [seat, result] of benchmarkGame(game, weights, points).entries()) {
      scores[seat] += result.wins + result.draws / 2;
    }
  }
  return scores.map((score) => score / (playableGames.length * openingSeeds.length));
}

let freshBenchmark: number | undefined;
export function skillReport(weights: Weights, points = 0) {
  const [first, second] = benchmarkSkill(weights, points);
  freshBenchmark ??= benchmarkSkill(starter).reduce((sum, seat) => sum + seat, 0) / 2;
  const rate = (first + second) / 2;
  const score = Math.round(100 * Math.max(0, rate - freshBenchmark) / (1 - freshBenchmark));
  return { score, first: Math.round(first * 100), second: Math.round(second * 100) };
}

export const skillScore = (weights: Weights, points = 0) => skillReport(weights, points).score;

// A complete game unlocks at most one point and changes the model by at most 0.04 total.
export function trainTier(game: GameId, positions: readonly Position[], moves: readonly number[], seat: Seat,
    weights: Weights, points: number) {
  const outcome = positions.at(-1)?.outcome;
  if (outcome === "playing" || outcome === undefined) return { weights, points, updates: 0 };
  const rules = games[game];
  const tier = tierFor(points);
  const changes = Array<number>(Math.max(2, tier)).fill(0);
  let updates = 0;
  for (const [i, move] of moves.entries()) {
    const position = positions[i];
    if (position.active !== (outcome === "draw" ? seat : outcome)) continue;
    const alternatives = rules.legal(position);
    if (alternatives.length < 2) continue;
    const target = tierFeatures(game, rules.apply(position, move), position.active);
    for (const alternative of alternatives) {
      const features = tierFeatures(game, rules.apply(position, alternative), position.active);
      for (let j = 0; j < tier; j++) changes[j] += (target[j] - features[j]) / alternatives.length;
    }
    updates++;
  }
  const amount = changes.reduce((sum, change) => sum + Math.abs(change), 0);
  const scale = amount ? Math.min(0.04 / amount, 1) : 0;
  const next = changes.map((change, i) => Math.max(-16, Math.min(16, (weights[i] ?? 0) + change * scale)));
  return { weights: [next[0], next[1], ...next.slice(2)] as Weights, points: Math.min(1000, points + 1), updates };
}

export function isTrainingPoints(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000;
}
