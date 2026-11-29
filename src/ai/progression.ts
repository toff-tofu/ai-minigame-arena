import { games, type GameId, type Position, type Seat } from "../game/catalog.ts";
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

const suite = Object.keys(games) as GameId[];
const seeds = [17, 113, 819, 2801, 4919, 10459];
function benchmark(weights: Weights, points?: number) {
  let matchPoints = 0;
  for (const game of suite) {
    const rules = games[game];
    for (const seed of seeds) {
      for (const seat of [0, 1] as const) {
        let position = rules.start(seed);
        for (let turn = 0; position.outcome === "playing"; turn++) {
          const opponent: Weights = seed % 3 === 2 ? starter : [2, 7];
          const search = position.active === seat && points !== undefined
            ? searchTier(game, position, weights, points, seed, turn)
            : searchGame(game, position, position.active === seat ? weights : opponent, seed, turn);
          let next = search.next();
          while (!next.done) next = search.next();
          position = rules.apply(position, next.value);
        }
        matchPoints += position.outcome === seat ? 1 : position.outcome === "draw" ? 0.5 : 0;
      }
    }
  }
  return matchPoints / (suite.length * seeds.length * 2);
}

let freshBenchmark: number | undefined;
export function skillScore(weights: Weights, points?: number): number {
  if (weights[0] === 0 && weights[1] === 0) return 0;
  freshBenchmark ??= benchmark(starter);
  const gain = benchmark(weights, points) - freshBenchmark;
  return Math.round(100 * Math.max(0, gain) / (1 - freshBenchmark));
}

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
