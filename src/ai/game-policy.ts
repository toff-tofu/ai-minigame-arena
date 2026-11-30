import { exploration, preferenceStep, rankCandidates, score, type Weights } from "./coaching.ts";
import { games, type GameId, type Position, type Seat } from "../game/catalog.ts";

type Evaluation = { values: Weights; offset: number };
function evaluate(game: GameId, next: Position, player: Seat): Evaluation {
  const opponent = player === 0 ? 1 : 0;
  if (next.outcome !== "playing") {
    return { values: [0, 0], offset: next.outcome === player ? 100 : next.outcome === opponent ? -100 : 0 };
  }
  const rules = games[game];
  return { values: [rules.potential(next, player), -rules.potential(next, opponent)], offset: 0 };
}

function value(candidate: Evaluation, weights: Weights) {
  return score(candidate.values, weights) + candidate.offset;
}

function evaluateMove(game: GameId, position: Position, move: number, weights: Weights): Evaluation {
  const rules = games[game];
  const next = rules.apply(position, move);
  const replies = rules.legal(next);
  let worst: Evaluation | undefined;
  for (const reply of replies) {
    const result = evaluate(game, rules.apply(next, reply), position.active);
    if (!worst || value(result, weights) < value(worst, weights)) worst = result;
  }
  return worst ?? evaluate(game, next, position.active);
}

export function rankGameMoves(game: GameId, position: Position, weights: Weights) {
  const moves = games[game].legal(position).map((move) => ({ move, ...evaluateMove(game, position, move, weights) }));
  return rankCandidates(moves, weights);
}

export function teachGame(game: GameId, position: Position, move: number, weights: Weights): Weights {
  const before = rankGameMoves(game, position, weights);
  const target = before.find((candidate) => candidate.move === move);
  if (!target) return weights;
  const updated = preferenceStep(before, target, weights);
  const after = rankGameMoves(game, position, updated).find((candidate) => candidate.move === move);
  return after && after.preference > target.preference + 1e-10 ? updated : weights;
}

export function* searchGame(game: GameId, position: Position, weights: Weights, seed = 0, turn = 0): Generator<number, number> {
  const legal = games[game].legal(position);
  const sample = exploration(weights, seed, turn);
  if (sample !== undefined && legal.length) {
    yield* legal;
    return legal[Math.floor(sample * legal.length)];
  }
  let best = -1;
  let bestValue = -Infinity;
  for (const move of legal) {
    const rating = value(evaluateMove(game, position, move, weights), weights);
    if (rating > bestValue) {
      best = move;
      bestValue = rating;
    }
    yield move;
  }
  return best;
}

export function tierFor(points: number) {
  return Math.min(10, 1 + Math.floor(points / 100));
}

const featureLabels = [
  "Your position", "Opponent threat penalty", "Strong positions", "Large opponent threat penalty",
  "Mutual threats", "Mobility penalty", "Your position × mobility", "Opponent threats × mobility penalty",
  "Position advantage", "High mobility",
];

export function describeWeightChanges(before: Weights, after: Weights) {
  return featureLabels.flatMap((label, index) => {
    const delta = (after[index] ?? 0) - (before[index] ?? 0);
    if (Math.abs(delta) < 1e-10) return [];
    return [{ label, delta }];
  }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

export function tierFeatures(game: GameId, next: Position, player: Seat) {
  const rules = games[game];
  const own = rules.potential(next, player);
  const rival = rules.potential(next, player === 0 ? 1 : 0);
  const mobility = rules.legal(next).length / 36;
  return [own, -rival, own * own, -rival * rival, own * rival,
    -mobility, own * mobility, -rival * mobility, (own - rival) ** 3, mobility * mobility];
}

export function* searchTier(game: GameId, position: Position, weights: Weights, points: number, seed: number, turn: number): Generator<number, number> {
  const rules = games[game];
  const legal = rules.legal(position);
  const tier = tierFor(points);
  const sample = exploration(weights, seed, turn);
  if (sample !== undefined && legal.length) {
    yield* legal;
    return legal[Math.floor(sample * legal.length)];
  }
  if (!legal.length) return -1;
  const player = position.active;
  const candidates = legal.map((move) => ({ move, state: rules.apply(position, move), rating: 0 }));
  let budget = Math.max(legal.length, tier * tier * 24 * legal.length);
  const cache = new Map<string, { value: number; bound: "exact" | "lower" | "upper" }>();
  function evaluateNode(state: Position, depth: number, alpha: number, beta: number): number | undefined {
    if (budget-- <= 0) return;
    if (state.outcome !== "playing") return state.outcome === "draw" ? 0 :
      state.outcome === player ? 1000 + depth : -1000 - depth;
    if (!depth) {
      return tierFeatures(game, state, player).slice(0, tier)
        .reduce((total, feature, i) => total + feature * (weights[i] ?? 0), 0);
    }
    const key = `${depth}:${state.active}:${state.cells.join(",")}`;
    const saved = cache.get(key);
    const lower = alpha;
    const upper = beta;
    if (saved) {
      if (saved.bound === "exact" || (saved.bound === "lower" && saved.value >= beta) ||
          (saved.bound === "upper" && saved.value <= alpha)) return saved.value;
    }

    const maximizing = state.active === player;
    let best = maximizing ? -Infinity : Infinity;
    for (const move of rules.legal(state)) {
      const value = evaluateNode(rules.apply(state, move), depth - 1, alpha, beta);
      if (value === undefined) return;
      if (maximizing) { best = Math.max(best, value); alpha = Math.max(alpha, best); }
      else { best = Math.min(best, value); beta = Math.min(beta, best); }
      if (alpha >= beta) break;
    }
    cache.set(key, { value: best, bound: best <= lower ? "upper" : best >= upper ? "lower" : "exact" });
    return best;
  }

  let best = legal[0];
  for (let depth = 0; depth < tier; depth++) {
    let high = -Infinity;
    let roundBest = best;
    for (const candidate of candidates) {
      const rating = evaluateNode(candidate.state, depth, high, Infinity);
      // Discard this whole depth if any candidate could not finish.
      if (rating === undefined) return best;
      candidate.rating = rating;
      if (rating > high) { roundBest = candidate.move; high = rating; }
      if (depth === 0) yield candidate.move;
    }
    best = roundBest;
    if (high >= 1000) break;
    candidates.sort((left, right) => right.rating - left.rating);
  }
  return best;
}
