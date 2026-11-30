import { isTrainingPoints, trainTier } from "../ai/progression.ts";
import type { Replay } from "../game/replays.ts";
import { describeWeightChanges, searchTier, tierFor } from "../ai/game-policy.ts";
import { games, isGameId, playableGames, type GameId, type Position } from "../game/catalog.ts";
import { isWeights, starter, type Weights } from "../ai/coaching.ts";
import { searchMoves, type Move } from "../ai/baselines.ts";
import { startDuel, playTurn, type Duel } from "../game/duel.ts";
import { HEIGHT, WIDTH, height, orientation, landingRow, drop, type Piece } from "../game/stacking.ts";

const strategies = ["height", "stability"] as const;
const colors = ["#65b6ff", "#ffbc69"];
const cellSize = 32;
const spawn = HEIGHT + 1;

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const play = element<HTMLButtonElement>("play");
const back = element<HTMLButtonElement>("back");
const step = element<HTMLButtonElement>("step");
const timeline = element<HTMLInputElement>("timeline");
const newMatchSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const status = element("status");
const contexts = strategies.map((_, i) => element<HTMLCanvasElement>(`board-${i}`).getContext("2d")!);

type Frame = { duel: Duel; player?: 0 | 1; added?: number[]; move?: Move };
type Pose = Move & { row: number };
type Turn = {
  player: 0 | 1;
  piece: Piece;
  search: Generator<Move, Move>;
  pose?: Pose;
  selected?: Move;
  landing?: number;
};

let practiceSeed = newMatchSeed();
let frames: Frame[] = [{ duel: startDuel(practiceSeed) }];
let cursor = 0;
let sparring = false;
let trainedThisMatch = false;
let archivedSeat: 0 | 1 | undefined;
const currentSeat = () => online?.seat ?? archivedSeat ?? 0;
let turn: Turn | undefined;
let mode: "paused" | "play" | "step" = "paused";
let timer: number | undefined;

const storageKey = "arena-weights-v2";
function loadWeights(): Weights {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (isWeights(value)) return value;
  } catch {
    // The viewer can still run when browser storage is unavailable.
  }
  return starter;
}
let weights = loadWeights();
let matchWeights = weights;
let points = 0;
try {
  const saved = JSON.parse(localStorage.getItem("arena-tier-points") ?? "0");
  if (isTrainingPoints(saved)) points = saved;
} catch {}
let matchPoints = points;
const feedback = element("training-feedback");
const skill = element("skill-score");
let benchmarkWorker: Worker | undefined;
let benchmarkKey = "";
function displayProgress() {
  element("training-xp").textContent = String(points === 1000 ? 100 : points % 100);
  element("bot-tier").textContent = String(tierFor(points));
  const key = JSON.stringify([tierFor(points), weights]);
  if (benchmarkKey === key) return;
  benchmarkKey = key;
  benchmarkWorker?.terminate();
  skill.textContent = "…";
  element("skill-seats").textContent = "";
  try {
    const worker = new Worker("/ui/skill-worker.ts", { type: "module" });
    benchmarkWorker = worker;
    worker.onmessage = ({ data }) => {
      if (benchmarkWorker !== worker) return;
      skill.textContent = String(data.score);
      element("skill-seats").textContent = `Benchmark points · Going first ${data.first}% · Going second ${data.second}%`;
      worker.terminate();
      benchmarkWorker = undefined;
    };
    worker.onerror = () => {
      if (benchmarkWorker !== worker) return;
      skill.textContent = "—";
      benchmarkKey = "";
      worker.terminate();
      benchmarkWorker = undefined;
    };
    worker.postMessage({ weights, points });
  } catch {
    skill.textContent = "—";
    benchmarkKey = "";
  }
}
displayProgress();
const learnedRoomsKey = "arena-trained-rooms-v2";
const learnedRooms = new Set<string>();
try {
  const saved: unknown = JSON.parse(localStorage.getItem(learnedRoomsKey) ?? "[]");
  if (Array.isArray(saved)) {
    for (const code of saved) if (typeof code === "string") learnedRooms.add(code);
  }
} catch {
  // Training is still available if storage is disabled.
}

type OnlinePose = Pose & { player: 0 | 1; piece: Piece; dropping: boolean };
const gameSelect = element<HTMLSelectElement>("game");
for (const id of playableGames) gameSelect.add(new Option(games[id].title, id));
type CatalogMatch = { id: GameId; positions: Position[]; moves: number[]; candidate?: number;
  search?: Generator<number, number> };
let catalog: CatalogMatch | undefined = startCatalog("tictactoe", practiceSeed);

function startCatalog(id: GameId, seed: number): CatalogMatch {
  return { id, positions: [games[id].start(seed)], moves: [] };
}

function appendCatalogMove(match: CatalogMatch, move: number) {
  match.moves.push(move);
  match.positions.push(games[match.id].apply(match.positions.at(-1)!, move));
}

type MatchPlayer = { username: string; tier: number };
type OnlineSnapshot = {
  players?: (MatchPlayer | null)[];
  catalogMoves?: number[];
  candidate?: number;
  seed: number;
  moves: (Move & { player: 0 | 1 })[];
  pose?: OnlinePose;
  phase: "waiting" | "playing" | "finished";
};
type OnlineBattle = { players?: (MatchPlayer | null)[]; code: string; seed: number; seat: 0 | 1; stream: EventSource;
  pose?: OnlinePose; phase: OnlineSnapshot["phase"] };
let online: OnlineBattle | undefined;
let requestPending = false;
const battleNote = element("battle-note");
const quickMatch = element<HTMLButtonElement>("quick-match");
let matchSearch: AbortController | undefined;
const widenSearch = element<HTMLButtonElement>("widen-search");
let searchTicket: string | undefined;
const createBattle = element<HTMLButtonElement>("create-battle");
const joinBattle = element<HTMLFormElement>("join-battle");
const battleCode = element<HTMLInputElement>("battle-code");

async function enterBattle(code?: string, random = false) {
  if (requestPending) return;
  requestPending = true;
  createBattle.disabled = true;
  const search = random ? new AbortController() : undefined;
  matchSearch = search;
  const ticket = random ? crypto.randomUUID() : undefined;
  searchTicket = ticket;
  const offerWiden = random ? window.setTimeout(() => {
    widenSearch.hidden = false;
  }, 8500) : undefined;
  quickMatch.textContent = random ? "Cancel search" : "Find opponent";
  quickMatch.disabled = !random;
  battleNote.textContent = random ? "Looking for an opponent within one tier…" : "Connecting…";
  try {
    const response = await fetch(random ? "/api/matchmaking" : code ? `/api/battles/${code}/join` : "/api/battles", {
      signal: search?.signal,
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ weights, points, game: gameSelect.value, ticket }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    online?.stream.close();
    resetReplaySave();
    pause();
    turn = undefined;
    cursor = 0;
    frames = [{ duel: startDuel(result.seed) }];
    catalog = isGameId(result.game) ? startCatalog(result.game, result.seed) : undefined;
    if (catalog) gameSelect.value = catalog.id;
    const stream = new EventSource(`/api/battles/${result.code}/events`);
    online = { ...result, stream, phase: "waiting" };
    battleCode.value = result.code;
    battleNote.textContent = random ? "Opponent found."
      : `Invite code ${result.code}. Share it with the other player.`;
    stream.onmessage = (event) => {
      if (online?.stream !== stream) return;
      const snapshot: OnlineSnapshot = JSON.parse(event.data);
      if (catalog) {
        const following = cursor === catalog.moves.length;
        for (const move of (snapshot.catalogMoves ?? []).slice(catalog.moves.length)) appendCatalogMove(catalog, move);
        if (following) cursor = catalog.moves.length;
        catalog.candidate = snapshot.candidate;
      } else {
        const following = cursor === frames.length - 1;
        for (const move of snapshot.moves.slice(frames.length - 1)) appendMove(move, move.player);
        if (following) cursor = frames.length - 1;
      }
      online.players = snapshot.players;
      online.pose = snapshot.pose;
      online.phase = snapshot.phase;
      battleNote.textContent = online.phase === "waiting" && !random
        ? `Invite code ${online.code}. Waiting for the other player.`
        : `Battle ${online.code}`;
      if (online.phase === "finished") stream.close();
      render();
    };
    stream.onerror = () => {
      if (online?.stream === stream) {
        battleNote.textContent = stream.readyState === EventSource.CLOSED
          ? "Battle connection closed. Start or join another battle."
          : "Battle connection interrupted. Reconnecting…";
      }
    };
    render();
  } catch (error) {
    battleNote.textContent = search?.signal.aborted ? "Search canceled."
      : error instanceof Error ? error.message : "Could not connect to battle.";
  } finally {
    requestPending = false;
    createBattle.disabled = false;
    matchSearch = undefined;
    searchTicket = undefined;
    window.clearTimeout(offerWiden);
    widenSearch.hidden = true;
    widenSearch.disabled = false;
    quickMatch.textContent = "Find opponent";
    quickMatch.disabled = false;
  }
}

widenSearch.onclick = async () => {
  const ticket = searchTicket;
  if (!ticket) return;
  widenSearch.disabled = true;
  try {
    const response = await fetch(`/api/matchmaking/${ticket}/widen`, { method: "POST" });
    if (searchTicket !== ticket) return;
    if (!response.ok) throw new Error((await response.json()).error);
    if (searchTicket === ticket) {
      widenSearch.hidden = true;
      battleNote.textContent = "Looking within three tiers. Wider matches require both players to opt in.";
    }
  } catch (error) {
    if (searchTicket === ticket) {
      widenSearch.disabled = false;
      battleNote.textContent = error instanceof Error ? error.message : "Couldn’t widen the search.";
    }
  }
};
quickMatch.onclick = () => matchSearch ? matchSearch.abort() : void enterBattle(undefined, true);
createBattle.onclick = () => void enterBattle();
joinBattle.onsubmit = (event) => {
  event.preventDefault();
  void enterBattle(battleCode.value.trim().toUpperCase());
};

function appendMove(move: Move, player: 0 | 1) {
  const duel = frames[frames.length - 1].duel;
  const result = playTurn(duel, move.column, move.turns);
  if (result.error) throw new Error(result.error);
  const before = duel.players[player].board;
  const added = [...result.duel.players[player].board].filter((cell) => !before.has(cell));
  frames.push({ duel: result.duel, player, added, move });
}

function drawCell(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, inset = 2) {
  ctx.fillStyle = color;
  ctx.fillRect(x * cellSize + inset, (HEIGHT + 3 - y) * cellSize + inset,
    cellSize - 2 * inset, cellSize - 2 * inset);
}

function playHumanMove(match: CatalogMatch, move: number) {
  const position = match.positions[cursor];
  if (!sparring || catalog !== match || cursor !== match.moves.length ||
      position.active !== 1 || !games[match.id].legal(position).includes(move)) return;
  appendCatalogMove(match, move);
  cursor++;
  pause();
  mode = "play";
  advance();
}

function trainFromCompletedMatch(match: CatalogMatch) {
  if (archivedSeat !== undefined || trainedThisMatch || match.positions.at(-1)!.outcome === "playing") return;
  trainedThisMatch = true;
  const code = online?.code;
  if (code && learnedRooms.has(code)) return;
  const seat = currentSeat();
  const learned = trainTier(match.id, match.positions, match.moves, seat, weights, points);
  if (accountKey) enqueueTraining({ id: code ? `online-${code}-${seat}` : crypto.randomUUID(), kind: "game", game: match.id,
    seed: online?.seed ?? practiceSeed, moves: [...match.moves], seat });
  const changes = describeWeightChanges(weights, learned.weights);
  const oldTier = tierFor(points);
  const advanced = learned.points > points;
  saveLearnedWeights(learned.weights, learned.points);
  const result = tierFor(points) > oldTier ? `Promoted to Tier ${tierFor(points)}.`
    : advanced ? "Game complete. +1 Training XP." : "Game complete. Tier 10 training XP is maxed out.";
  feedback.textContent = changes.length ? `${result} Updated ${changes.length} model ${changes.length === 1 ? "weight" : "weights"}.`
    : `${result} No model weights changed this game.`;
  element("weight-changes").replaceChildren(...changes.map(({ label, delta }) => {
    const item = document.createElement("li");
    const amount = Math.abs(delta);
    const formatted = amount < 0.001 ? amount.toPrecision(2) : amount.toFixed(3);
    item.textContent = `${label} ${delta > 0 ? "+" : "−"}${formatted}`;
    return item;
  }));
  if (code) {
    learnedRooms.add(code);
    try { localStorage.setItem(learnedRoomsKey, JSON.stringify([...learnedRooms].slice(-200))); } catch {}
  }
}

function moveButton(label: string, activate: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.onclick = activate;
  return button;
}

function renderCatalog(match: CatalogMatch) {
  const rules = games[match.id];
  const position = match.positions[cursor];
  const last = match.moves.length;
  const live = cursor === last;
  const labels = sparring ? ["Your bot", "You"] :
    online ? [0, 1].map((seat) => online?.players?.[seat]?.username ?? `Player ${seat + 1}`)
      : archivedSeat !== undefined ? ["Player 1", "Player 2"] : ["Your bot · Side 1", "Your bot · Side 2"];
  if (online || archivedSeat !== undefined) labels[currentSeat()] += " · Your bot";
  element("catalog-title").textContent = rules.title;
  element("catalog-rules").textContent = rules.instructions;
  const grid = element("catalog-grid");
  grid.style.setProperty("--columns", String(Math.min(rules.columns, position.cells.length)));
  const candidate = live ? match.candidate : undefined;
  const preview = (move: number) => rules.preview?.(move) ?? { cell: move, label: `Testing tile ${move + 1}` };
  const lastMove = match.moves[cursor - 1];
  const human = sparring && live && position.active === 1 && position.outcome === "playing";
  const legal = human ? rules.legal(position) : [];
  const columns = element("catalog-columns");
  columns.hidden = rules.controls !== "columns" || !human;
  if (!columns.hidden) {
    columns.style.setProperty("--columns", String(rules.columns));
    columns.replaceChildren(...Array.from({ length: rules.columns }, (_, col) => {
      const move = legal.find((cell) => cell % rules.columns === col);
      const button = moveButton(String(col + 1), () => { if (move !== undefined) playHumanMove(match, move); });
      button.disabled = move === undefined;
      button.setAttribute("aria-label", `Drop in column ${col + 1}`);
      return button;
    }));
  }
  grid.replaceChildren(...position.cells.map((value, i) => {
    const columnMove = rules.controls === "columns" && legal.find((cell) => cell % rules.columns === i % rules.columns);
    const move = typeof columnMove === "number" ? columnMove : legal.includes(i) ? i : undefined;
    const interactive = rules.controls !== "piles" && move !== undefined;
    const tile = interactive ? moveButton(rules.label(value), () => playHumanMove(match, move)) : document.createElement("span");
    if (!interactive) tile.textContent = rules.label(value);
    tile.className = "game-tile";
    if (interactive) {
      tile.setAttribute("aria-label", rules.controls === "columns"
        ? `Drop in column ${i % rules.columns + 1}` : `Play tile ${i + 1}, ${rules.label(value)}`);
      if (rules.controls === "columns") tile.tabIndex = -1;
    }
    if (candidate !== undefined && i === preview(candidate).cell) tile.dataset.candidate = "";
    if (lastMove !== undefined && i === preview(lastMove).cell) tile.dataset.last = "";
    if (rules.controls !== "piles" || !human) return tile;
    const pile = document.createElement("div");
    pile.className = "pile";
    const title = document.createElement("p");
    title.textContent = `Pile ${i + 1} · ${value} left`;
    pile.append(title);
    for (const move of legal) {
      const target = rules.preview?.(move);
      if (!target || target.cell !== i) continue;
      const button = moveButton(`Take ${target.count}`, () => playHumanMove(match, move));
      button.setAttribute("aria-label", `Take ${target.count} from pile ${i + 1}`);
      pile.append(button);
    }
    return pile;
  }));
  element("catalog-move").textContent = candidate === undefined ? "" : preview(candidate).label;
  const message = online?.phase === "waiting" ? "Waiting for a second bot."
    : position.outcome === "draw" ? "Draw."
    : position.outcome !== "playing" ? sparring && position.outcome === 1 ? "You win." : `${labels[position.outcome]} wins.`
    : human ? rules.controls === "piles" ? "Your turn. Choose how many to take."
      : rules.controls === "columns" ? "Your turn. Click a column." : "Your turn. Click a tile."
    : live ? `${labels[position.active]} to move.` : `Reviewing turn ${cursor}.`;
  if (status.textContent !== message) status.textContent = message;
  play.textContent = mode === "paused" ? "Play" : "Pause";
  play.disabled = Boolean(online) || human || (live && position.outcome !== "playing");
  step.disabled = online ? live : human || mode !== "paused" || (live && position.outcome !== "playing");
  back.disabled = cursor === 0;
  timeline.disabled = last === 0;
  timeline.max = String(last);
  timeline.value = String(cursor);
  element("turn").textContent = `${cursor} / ${last}`;
}

function advanceCatalog(match: CatalogMatch) {
  let delay = 100;
  if (cursor < match.moves.length) {
    cursor++;
    delay = 350;
    if (mode === "step") mode = "paused";
  } else {
    const position = match.positions[cursor];
    if (position.outcome !== "playing" || (sparring && position.active === 1)) mode = "paused";
    else {
      match.search ??= searchTier(match.id, position, matchWeights, matchPoints, practiceSeed, cursor);
      const next = match.search.next();
      if (next.done) {
        appendCatalogMove(match, next.value);
        cursor++;
        match.search = undefined;
        match.candidate = undefined;
        delay = 430;
        const nextPosition = match.positions[cursor];
        if (mode === "step" || nextPosition.outcome !== "playing" || (sparring && nextPosition.active === 1)) {
          mode = "paused";
        }
      } else {
        match.candidate = next.value;
      }
    }
  }
  render();
  if (mode !== "paused") timer = window.setTimeout(advance, delay);
}

function render() {
  const players = element("match-players");
  players.hidden = !online;
  players.textContent = online ? [0, 1].map((seat) => {
    const player = online?.players?.[seat];
    return player ? `${player.username}${online?.seat === seat ? " (you)" : ""} · Tier ${player.tier}`
      : "Waiting for player";
  }).join("  vs  ") : "";
  if (catalog) trainFromCompletedMatch(catalog);
  maybeSaveReplay();
  element("boards").hidden = Boolean(catalog);
  element("catalog-board").hidden = !catalog;
  if (catalog) return renderCatalog(catalog);
  const frame = frames[cursor];
  const live = cursor === frames.length - 1;
  const labels = ["Player 1", "Player 2"];
  const remotePose = live ? online?.pose : undefined;
  for (const [i, ctx] of contexts.entries()) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const player = frame.duel.players[i];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) drawCell(ctx, x, y, "#172235", 1);
    }
    for (const cell of player.board) {
      const fresh = frame.player === i && frame.added?.includes(cell);
      drawCell(ctx, cell % WIDTH, Math.floor(cell / WIDTH), fresh ? "#f3f8ff" : colors[i]);
    }
    if (remotePose?.player === i) {
      for (const [x, y] of orientation(remotePose.piece, remotePose.turns)) {
        drawCell(ctx, remotePose.column + x, remotePose.row + y, remotePose.dropping ? "#fff" : colors[i]);
      }
    }
    if (live && turn?.player === i && turn.pose) {
      const { column, turns, row } = turn.pose;
      for (const [x, y] of orientation(turn.piece, turns)) {
        drawCell(ctx, column + x, row + y, turn.selected ? "#ffffff" : colors[i]);
      }
    }
    element(`name-${i}`).textContent = (online || archivedSeat !== undefined) && currentSeat() === i ? `${labels[i]} · Your bot` : labels[i];
    element(`score-${i}`).textContent = String(player.score);
    element(`bust-${i}`).textContent = player.bust ? `Bust. ${player.bust}` : "";
  }
  const { outcome, active } = frame.duel;
  const finished = outcome !== "playing";
  const moving = live && turn;
  const message = online?.phase === "waiting" ? "Waiting for a second bot."
    : remotePose ? `${labels[active]} is ${remotePose.dropping ? "dropping" : "testing placements for"} its ${remotePose.piece}.`
    : finished
    ? outcome === "draw" ? "Draw." : sparring && outcome === 1 ? "You win." : `${labels[outcome]} wins.`
    : !live ? `Turn ${cursor}. Reviewing a completed position.`
    : moving ? `${labels[active]} is ${moving.selected ? "dropping" : "testing placements for"} its ${moving.piece}.`
    : `${labels[active]} to move.`;
  if (status.textContent !== message) status.textContent = message;
  play.textContent = mode === "paused" ? "Play" : "Pause";
  play.disabled = Boolean(online) || finished;
  step.disabled = online ? live : finished || mode !== "paused";
  back.disabled = cursor === 0;
  timeline.max = String(frames.length - 1);
  timeline.value = String(cursor);
  timeline.disabled = frames.length === 1;
  element("turn").textContent = `${cursor} / ${frames.length - 1}`;
}

function advance() {
  timer = undefined;
  if (mode === "paused") return;
  if (catalog) return advanceCatalog(catalog);
  let delay = 38;
  if (cursor < frames.length - 1) {
    cursor++;
    delay = 350;
    if (mode === "step") mode = "paused";
  } else {
    const duel = frames[cursor].duel;
    if (sparring && duel.active === 1) mode = "paused";
    else if (duel.outcome === "playing") {
      if (!turn) {
        const player = duel.active;
        const { board, turns } = duel.players[player];
        const piece = duel.pieces[turns];
        turn = { player, piece, search: searchMoves(board, piece, player === 0 ? matchWeights : "stability", practiceSeed, cursor) };
      }

      if (!turn.selected) {
        const candidate = turn.search.next();
        turn.pose = { ...candidate.value, row: spawn };
        if (candidate.done) {
          turn.selected = candidate.value;
          turn.landing = landingRow(duel.players[turn.player].board,
            orientation(turn.piece, candidate.value.turns), candidate.value.column);
          delay = 150;
        }
      } else if (turn.pose!.row > turn.landing!) {
        turn.pose!.row--;
      } else {
        const { player, selected } = turn;
        appendMove(selected, player);
        cursor++;
        turn = undefined;
        delay = 420;
        if (mode === "step") mode = "paused";
      }
    }
  }

  if (frames[cursor].duel.outcome !== "playing" || (sparring && cursor === frames.length - 1 && frames[cursor].duel.active === 1)) mode = "paused";
  render();
  if (mode !== "paused") timer = window.setTimeout(advance, delay);
}

function pause() {
  window.clearTimeout(timer);
  timer = undefined;
  mode = "paused";
}

play.onclick = () => {
  if (mode !== "paused") {
    pause();
    render();
  } else {
    mode = "play";
    advance();
  }
};
step.onclick = () => {
  if (online) {
    if (cursor < (catalog?.moves.length ?? frames.length - 1)) cursor++;
    render();
    return;
  }
  mode = "step";
  advance();
};
back.onclick = () => {
  pause();
  cursor--;
  render();
};
timeline.oninput = () => {
  pause();
  cursor = timeline.valueAsNumber;
  render();
};
function startLocalMatch(action: "preview" | "watch" | "play") {
  if (requestPending) return;
  online?.stream.close();
  online = undefined;
  resetReplaySave();
  sparring = action === "play";
  battleNote.textContent = sparring ? "Your bot reviews the game when it finishes." : "";
  pause();
  turn = undefined;
  cursor = 0;
  matchWeights = weights;
  matchPoints = points;
  practiceSeed = newMatchSeed();
  frames = [{ duel: startDuel(practiceSeed) }];
  catalog = startCatalog(isGameId(gameSelect.value) ? gameSelect.value : "tictactoe", practiceSeed);
  if (action === "preview") render();
  else {
    mode = "play";
    advance();
  }
}
element<HTMLFormElement>("match").onsubmit = (event) => {
  event.preventDefault();
  startLocalMatch((event.submitter as HTMLButtonElement | null)?.value === "play" ? "play" : "watch");
};
function saveLearnedWeights(updated: Weights, updatedPoints = points) {
  weights = updated;
  points = updatedPoints;
  if (!online && !catalog?.moves.length && !catalog?.search) {
    matchWeights = updated;
    matchPoints = points;
  }
  displayProgress();
  if (accountKey) return "Syncing to your account.";
  try {
    localStorage.setItem(storageKey, JSON.stringify(weights));
    localStorage.setItem("arena-tier-points", JSON.stringify(points));
    return "Saved in this browser.";
  } catch {
    return "Saved for this page session.";
  }
}

let accountVersion: number | undefined;
const accountStatus = element("account-status");
const accountPanel = element("account");
const accountActions = element("account-actions");
const usernameForm = element<HTMLFormElement>("username-form");
const usernameInput = element<HTMLInputElement>("username");
const usernameStatus = element("username-status");
const signIn = element("sign-in");

async function accountRequest(method = "GET", path = "/api/account", body?: unknown) {
  const response = await fetch(path, {
    method, headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

usernameForm.onsubmit = async (event) => {
  event.preventDefault();
  const button = usernameForm.querySelector("button")!;
  button.disabled = true;
  usernameStatus.textContent = "Saving username…";
  try {
    const data = await accountRequest("PUT", "/api/account/username", { username: usernameInput.value });
    usernameInput.value = data.username;
    usernameStatus.textContent = "Username saved for future matches.";
  } catch (error) {
    usernameStatus.textContent = error instanceof Error ? error.message : "Couldn’t save username.";
  } finally {
    button.disabled = false;
  }
};

type HistoryItem = { replay: Replay; outcome: "draw" | 0 | 1; saved_at: string };
const historyDialog = element<HTMLDialogElement>("match-history");
const historyList = element("history-list");
const historyStatus = element("history-status");
const historyMore = element<HTMLButtonElement>("history-more");
const replayStatus = element("replay-save-status");
let historyOffset = 0;
let loadingHistory = false;
let saveAttempted = false;
let replayGeneration = 0;

function resetReplaySave() {
  sparring = false;
  trainedThisMatch = false;
  feedback.textContent = "";
  element("weight-changes").replaceChildren();
  saveAttempted = false;
  replayGeneration++;
  archivedSeat = undefined;
  replayStatus.hidden = true;
}

function completedReplay(): Replay | undefined {
  const outcome = catalog ? catalog.positions.at(-1)!.outcome : frames.at(-1)!.duel.outcome;
  if (outcome === "playing") return;
  const metadata = { id: crypto.randomUUID(), seed: practiceSeed, seat: 0 as const, mode: sparring ? "training" as const : "practice" as const };
  if (catalog) {
    return { ...metadata, game: catalog.id, moves: [...catalog.moves] };
  }
  const moves = frames.slice(1).map(({ move, player }) => ({ ...move!, player: player! }));
  return { ...metadata, game: "stacking", moves };
}

function maybeSaveReplay() {
  if (online || saveAttempted || archivedSeat !== undefined || accountVersion === undefined) return;
  const replay = completedReplay();
  if (!replay) return;
  saveAttempted = true;
  const generation = replayGeneration;
  const save = async () => {
    try {
      await accountRequest("POST", "/api/account/replays", replay);
      if (generation !== replayGeneration) return;
      replayStatus.textContent = "Saved to match history.";
      replayStatus.hidden = false;
    } catch {
      if (generation !== replayGeneration) return;
      const retry = document.createElement("button");
      retry.textContent = "Retry replay save";
      retry.onclick = () => {
        replayStatus.hidden = true;
        void save();
      };
      replayStatus.replaceChildren("Couldn’t save this replay. ", retry);
      replayStatus.hidden = false;
    }
  };
  void save();
}

function openReplay(replay: Replay) {
  pause();
  matchSearch?.abort();
  online?.stream.close();
  online = undefined;
  turn = undefined;
  resetReplaySave();
  archivedSeat = replay.seat;
  if (replay.game !== "stacking" && replay.game !== "four") gameSelect.value = replay.game;
  frames = [{ duel: startDuel(replay.seed) }];
  if (replay.game === "stacking") {
    catalog = undefined;
    for (const move of replay.moves) appendMove(move, move.player);
    cursor = frames.length - 1;
  } else {
    catalog = startCatalog(replay.game, replay.seed);
    for (const move of replay.moves) appendCatalogMove(catalog, move);
    cursor = catalog.moves.length;
  }
  battleNote.textContent = "Watching a saved replay.";
  historyDialog.close();
  render();
}

async function showHistory(reset: boolean) {
  if (loadingHistory) return;
  loadingHistory = true;
  if (reset) {
    historyOffset = 0;
    historyList.replaceChildren();
  }
  historyMore.disabled = true;
  historyStatus.textContent = "Loading…";
  try {
    const data = await accountRequest("GET", `/api/account/replays?offset=${historyOffset}`);
    const items: HistoryItem[] = data.items;
    for (const item of items) {
      const listItem = document.createElement("li");
      const button = document.createElement("button");
      const { replay, outcome } = item;
      const title = replay.game === "stacking" ? "Block Stacking" : games[replay.game].title;
      const result = outcome === "draw" ? "Draw" : outcome === (replay.mode === "training" ? 1 : replay.seat) ? "Win" : "Loss";
      const date = new Date(item.saved_at).toLocaleDateString();
      button.textContent = `${title} · ${result} · ${replay.mode === "online" ? "Online" : replay.mode === "training" ? "Vs your bot" : "Self-play"} · ${date}`;
      button.onclick = () => openReplay(replay);
      listItem.append(button);
      historyList.append(listItem);
    }
    historyOffset += items.length;
    historyMore.hidden = !data.more;
    historyStatus.textContent = historyOffset === 0 ? "Finish a match while signed in to see it here." : "";
  } catch {
    historyStatus.textContent = "Couldn’t load match history. Close it and try again.";
  } finally {
    loadingHistory = false;
    historyMore.disabled = false;
  }
}

element("history-open").onclick = () => {
  if (requestPending || historyDialog.open) return;
  historyDialog.showModal();
  void showHistory(true);
};
historyMore.onclick = () => void showHistory(false);

type TrainingOperation = { id: string } & (
  { kind: "initialize"; weights: Weights; points: number } |
  { kind: "game"; game: GameId; seed: number; moves: number[]; seat: 0 | 1 }
);
let accountKey: string | undefined;
let operations: TrainingOperation[] = [];
let syncBusy = false;
let retry: number | undefined;

const operationKey = (account: string, id = "") => `arena-training-${account}:${id}`;

function enqueueTraining(operation: TrainingOperation) {
  operations.push(operation);
  if (accountKey) {
    try {
      localStorage.setItem(operationKey(accountKey, operation.id), JSON.stringify({ at: Date.now(), operation }));
    } catch {}
  }
  void syncTraining();
}

async function syncTraining() {
  if (!accountKey || syncBusy || !operations.length) return;
  const key = accountKey;
  syncBusy = true;
  window.clearTimeout(retry);
  accountStatus.textContent = "Syncing training…";
  try {
    while (accountKey === key && operations.length) {
      const result = await accountRequest("POST", "/api/account/training", { account: key, ...operations[0] });
      if (accountKey !== key) return;
      const completed = operations.shift()!;
      try { localStorage.removeItem(operationKey(key, completed.id)); } catch {}
      accountVersion = result.version;
      if (isWeights(result.weights) && operations.length === 0) saveLearnedWeights(result.weights, result.points ?? 0);
    }
    if (accountKey === key) accountStatus.textContent = "Training synced.";
  } catch (error) {
    if (accountKey !== key) return;
    const status = (error as { status?: number }).status;
    if (status === 401 || status === 409) {
      accountStatus.textContent = "Sign in again to resume training sync.";
    } else {
      accountStatus.textContent = "Training is waiting to sync. Retrying automatically.";
      retry = window.setTimeout(() => void syncTraining(), 5000);
    }
  } finally {
    syncBusy = false;
    if (accountKey && accountKey !== key) void syncTraining();
  }
}

async function loadAccount() {
  const data = await accountRequest();
  accountPanel.hidden = !data.enabled;
  accountActions.hidden = !data.signedIn;
  usernameForm.hidden = !data.signedIn;
  usernameInput.value = data.username ?? "";
  usernameStatus.textContent = "";
  signIn.hidden = Boolean(data.signedIn);
  accountVersion = data.version;
  accountKey = data.signedIn ? data.account : undefined;
  operations = [];
  if (accountKey) {
    try {
      const pending: { at: number; operation: TrainingOperation }[] = [];
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (!key?.startsWith(operationKey(accountKey))) continue;
        const saved = JSON.parse(localStorage.getItem(key) ?? "null");
        if (saved?.operation) pending.push(saved);
      }
      operations = pending.sort((left, right) => left.at - right.at).map((entry) => entry.operation);
    } catch {}
    if (isWeights(data.weights)) {
      saveLearnedWeights(data.weights, data.points ?? 0);
      accountStatus.textContent = "Training synced.";
    } else if (!operations.length) {
      enqueueTraining({ id: crypto.randomUUID(), kind: "initialize", weights: loadWeights(), points });
    }
    void syncTraining();
  } else {
    let guestPoints = 0;
    try { const saved = JSON.parse(localStorage.getItem("arena-tier-points") ?? "0"); if (isTrainingPoints(saved)) guestPoints = saved; } catch {}
    saveLearnedWeights(loadWeights(), guestPoints);
    accountStatus.textContent = new URLSearchParams(location.search).get("signin") === "failed"
      ? "Google sign-in did not complete. Try again." : "";
  }
  maybeSaveReplay();
}

element("sign-out").onclick = async (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  button.disabled = true;
  try {
    await accountRequest("POST", "/api/account/logout");
    await loadAccount();
  } catch {
    accountStatus.textContent = "Couldn’t sign out. Try again.";
  } finally {
    button.disabled = false;
  }
};
window.addEventListener("online", () => void syncTraining());
window.addEventListener("focus", () => {
  const key = accountKey;
  if (!key || syncBusy || operations.length) return;
  void accountRequest().then((data) => {
    if (data.account !== key || accountKey !== key || syncBusy || operations.length ||
        !isWeights(data.weights) || data.version <= (accountVersion ?? -1)) return;
    accountVersion = data.version;
    saveLearnedWeights(data.weights, data.points ?? 0);
    accountStatus.textContent = "Training synced.";
  }).catch(() => {});
});
void loadAccount().catch(() => {});
gameSelect.onchange = () => {
  if (!online && !sparring && !requestPending) startLocalMatch("preview");
};
async function refreshPresence() {
  let id = presenceId;
  try {
    id = localStorage.getItem("arena-presence") ?? id;
    localStorage.setItem("arena-presence", id);
  } catch {}
  try {
    const response = await fetch(`/api/presence/${id}`, { method: "POST" });
    if (!response.ok) return;
    const { online: count } = await response.json();
    element("online-count").textContent = `${count} online · includes you`;
  } catch {
    element("online-count").textContent = "Online count unavailable";
  }
}
const presenceId = crypto.randomUUID();
void refreshPresence();
window.setInterval(() => void refreshPresence(), 15000);
render();
