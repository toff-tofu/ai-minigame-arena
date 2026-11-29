import { games, type GameId, type Position, type Seat } from "../game/catalog.ts";
import { searchGame, teachGame } from "./game-policy.ts";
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
function benchmark(weights: Weights) {
  let points = 0;
  for (const game of suite) {
    const rules = games[game];
    for (const seed of seeds) {
      for (const seat of [0, 1] as const) {
        let position = rules.start(seed);
        for (let turn = 0; position.outcome === "playing"; turn++) {
          const opponent: Weights = seed % 3 === 2 ? starter : [2, 7];
          const search = searchGame(game, position, position.active === seat ? weights : opponent, seed, turn);
          let next = search.next();
          while (!next.done) next = search.next();
          position = rules.apply(position, next.value);
        }
        points += position.outcome === seat ? 1 : position.outcome === "draw" ? 0.5 : 0;
      }
    }
  }
  return points / (suite.length * seeds.length * 2);
}

let freshBenchmark: number | undefined;
export function skillScore(weights: Weights): number {
  if (weights[0] === 0 && weights[1] === 0) return 0;
  freshBenchmark ??= benchmark(starter);
  const gain = benchmark(weights) - freshBenchmark;
  return Math.round(100 * Math.max(0, gain) / (1 - freshBenchmark));
}
