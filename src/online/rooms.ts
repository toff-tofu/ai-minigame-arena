import { isTrainingPoints } from "../ai/progression.ts";
import type { Replay } from "../game/replays.ts";
import { games, isGameId, type GameId, type Position } from "../game/catalog.ts";
import { searchTier, tierFor } from "../ai/game-policy.ts";
import { randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { searchMoves, type Move } from "../ai/baselines.ts";
import { isWeights, type Weights } from "../ai/coaching.ts";
import { playTurn, startDuel, type Duel } from "../game/duel.ts";
import { HEIGHT, landingRow, orientation, type Piece } from "../game/stacking.ts";

type PlayedMove = Move & { player: 0 | 1 };
type Pose = PlayedMove & { piece: Piece; row: number; dropping: boolean };
type Room = {
  seed: number;
  owners: [string?, string?];
  usernames: [string?, string?];
  saveReplay?: SaveReplay;
  catalog?: { id: GameId; position: Position; moves: number[]; candidate?: number };
  models: [Weights, Weights?];
  points: [number, number];
  matchmaking?: boolean;
  duel: Duel;
  moves: PlayedMove[];
  pose?: Pose;
  viewers: Set<ServerResponse>;
  timer?: ReturnType<typeof setTimeout>;
  expiry?: ReturnType<typeof setTimeout>;
};

function send(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

type Entry = { weights: Weights; points?: number; game?: GameId; ticket?: string };
type QueueEntry = Entry & { owner?: string; username?: string; joinedAt: number; widened: boolean };
const widenAfter = 8000;
const ticketPattern = /^[a-f0-9-]{36}$/;

export function canPair(first: QueueEntry, second: QueueEntry) {
  const gap = Math.abs(tierFor(first.points ?? 0) - tierFor(second.points ?? 0));
  return first.game === second.game && (gap <= 1 || (gap <= 3 && first.widened && second.widened));
}

async function readEntry(request: IncomingMessage): Promise<Entry | undefined> {
  let body = "";
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    body += chunk.toString();
    if (body.length > 256) return;
  }
  try {
    const value: unknown = JSON.parse(body);
    if (isWeights(value)) return { weights: value };
    if (value && typeof value === "object" && "weights" in value && isWeights(value.weights) &&
        "game" in value && isGameId(value.game)) return { weights: value.weights, game: value.game, ticket: "ticket" in value && typeof value.ticket === "string" && ticketPattern.test(value.ticket) ? value.ticket : undefined, points: "points" in value && isTrainingPoints(value.points) ? value.points : 0 };
  } catch {
    return;
  }
}

function snapshot(room: Room) {
  const players = room.models.map((model, seat) => model ? {
    username: room.usernames[seat] ?? (room.owners[seat] ? `Player ${seat + 1}` : "Guest"),
    tier: tierFor(room.points[seat]),
  } : null);
  if (room.catalog) {
    const { id, moves, candidate, position } = room.catalog;
    return { players, seed: room.seed, game: id, catalogMoves: moves, candidate,
      phase: !room.models[1] ? "waiting" : position.outcome === "playing" ? "playing" : "finished" };
  }
  return { players, seed: room.seed, moves: room.moves, pose: room.pose,
    phase: !room.models[1] ? "waiting" : room.duel.outcome === "playing" ? "playing" : "finished" };
}

function emit(room: Room, viewer: ServerResponse) {
  if (viewer.writableLength > 16_384) {
    viewer.destroy();
    return;
  }
  viewer.write(`data: ${JSON.stringify(snapshot(room))}\n\n`);
}

function broadcast(room: Room) {
  for (const viewer of room.viewers) emit(room, viewer);
}

type SaveReplay = (owner: string, replay: Replay, outcome: "draw" | 0 | 1) => Promise<void>;

function saveCompletedRoom(room: Room, outcome: "draw" | 0 | 1) {
  if (room.matchmaking) {
    const [first, second] = room.points.map(tierFor);
    const lowerTierWon = outcome !== "draw" && first !== second && outcome === (first < second ? 0 : 1);
    console.info(JSON.stringify({ event: "matchmaking_result", game: room.catalog?.id,
      tierGap: Math.abs(first - second), draw: outcome === "draw", lowerTierWon }));
  }
  if (!room.saveReplay) return;
  for (const seat of [0, 1] as const) {
    const owner = room.owners[seat];
    if (!owner) continue;
    const common = { id: randomUUID(), seed: room.seed, seat, mode: "online" as const };
    const replay: Replay = room.catalog
      ? { ...common, game: room.catalog.id, moves: [...room.catalog.moves] }
      : { ...common, game: "stacking", moves: [...room.moves] };
    void room.saveReplay(owner, replay, outcome).catch(() => console.error("Could not save finished battle"));
  }
}

function runTurn(room: Room, delay: number) {
  const player = room.duel.active;
  const { board, turns } = room.duel.players[player];
  const piece = room.duel.pieces[turns];
  const search = searchMoves(board, piece, room.models[player]!, room.seed, room.moves.length);
  function schedule(action: () => void, ticks = 1) {
    room.timer = setTimeout(action, delay * ticks);
  }
  function examine() {
    const candidate = search.next();
    const move = candidate.value;
    room.pose = { player, piece, ...move, row: HEIGHT + 1, dropping: candidate.done };
    broadcast(room);
    if (!candidate.done) {
      schedule(examine);
      return;
    }
    const landing = landingRow(board, orientation(piece, move.turns), move.column);
    function descend() {
      if (room.pose!.row > landing) {
        room.pose!.row--;
        broadcast(room);
        schedule(descend);
        return;
      }
      room.duel = playTurn(room.duel, move.column, move.turns).duel;
      room.moves.push({ player, ...move });
      room.pose = undefined;
      broadcast(room);
      if (room.duel.outcome === "playing") schedule(() => runTurn(room, delay), 10);
      else saveCompletedRoom(room, room.duel.outcome);
    }
    schedule(descend, 4);
  }
  examine();
}

function runCatalogTurn(room: Room, delay: number) {
  const catalog = room.catalog!;
  const { position, id } = catalog;
  const search = searchTier(id, position, room.models[position.active]!, room.points[position.active], room.seed, catalog.moves.length);
  function examine() {
    const next = search.next();
    if (!next.done) {
      catalog.candidate = next.value;
      broadcast(room);
      room.timer = setTimeout(examine, delay * 2);
      return;
    }
    catalog.position = games[id].apply(position, next.value);
    catalog.moves.push(next.value);
    catalog.candidate = undefined;
    broadcast(room);
    if (catalog.position.outcome === "playing") {
      room.timer = setTimeout(() => runCatalogTurn(room, delay), delay * 14);
    } else {
      saveCompletedRoom(room, catalog.position.outcome);
    }
  }
  examine();
}

export function createRooms(delay = 38, saveReplay?: SaveReplay, widenDelay = widenAfter) {
  const rooms = new Map<string, Room>();
  let closed = false;
  const waiting = new Map<ServerResponse, QueueEntry>();
  const presence = new Map<string, number>();
  function createRoom(weights: Weights, game?: GameId, owner?: string, points = 0, username?: string) {
    let code: string;
    do { code = randomBytes(6).toString("hex").toUpperCase(); } while (rooms.has(code));
    const seed = randomBytes(4).readUInt32LE();
    const room: Room = { seed, owners: [owner], usernames: [username], saveReplay, models: [weights], points: [points, 0], duel: startDuel(seed), moves: [], viewers: new Set() };
    if (game) room.catalog = { id: game, position: games[game].start(seed), moves: [] };
    rooms.set(code, room);
    room.expiry = setTimeout(() => {
      rooms.delete(code);
      clearTimeout(room.timer);
      for (const viewer of room.viewers) viewer.end();
    }, 30 * 60 * 1000);
    room.expiry.unref();
    return { code, room };
  }
  function start(room: Room, weights: Weights, owner?: string, points = 0, username?: string) {
    room.models[1] = weights;
    room.points[1] = points;
    room.owners[1] = owner;
    room.usernames[1] = username;
    room.timer = setTimeout(() => room.catalog ? runCatalogTurn(room, delay) : runTurn(room, delay), delay * 10);
    broadcast(room);
  }
  function pair(response: ServerResponse, entry: QueueEntry) {
    if (rooms.size >= 100 || response.destroyed) return;
    for (const [partner, queued] of waiting) {
      if (partner.destroyed) { waiting.delete(partner); continue; }
      if (partner === response || !canPair(entry, queued)) continue;
      if (entry.owner && entry.owner === queued.owner) continue;
      waiting.delete(partner);
      waiting.delete(response);
      const firstIsQueued = queued.joinedAt <= entry.joinedAt;
      const first = firstIsQueued ? queued : entry;
      const second = firstIsQueued ? entry : queued;
      const { code, room } = createRoom(first.weights, first.game, first.owner, first.points, first.username);
      room.matchmaking = true;
      const details = { code, seed: room.seed, game: room.catalog?.id };
      send(partner, 200, { ...details, seat: firstIsQueued ? 0 : 1 });
      send(response, 200, { ...details, seat: firstIsQueued ? 1 : 0 });
      console.info(JSON.stringify({ event: "matchmaking_paired", game: first.game,
        tierGap: Math.abs(tierFor(first.points ?? 0) - tierFor(second.points ?? 0)),
        waitMs: [Date.now() - first.joinedAt, Date.now() - second.joinedAt] }));
      start(room, second.weights, second.owner, second.points, second.username);
      return true;
    }
  }

  async function matchmake(request: IncomingMessage, response: ServerResponse, owner?: string, username?: string) {
    const entry = await readEntry(request);
    if (!entry?.game || entry.game === "four") return send(response, 400, { error: "Choose an available game." });
    if (response.destroyed) return;
    if (closed || rooms.size >= 100) return send(response, 503, { error: "Arena is busy. Try again shortly." });
    const queued = { ...entry, owner, username, joinedAt: Date.now(), widened: false };
    if (pair(response, queued)) return;
    if (waiting.size >= 100) return send(response, 503, { error: "Queue is full." });
    waiting.set(response, queued);
    const expires = setTimeout(() => {
      waiting.delete(response);
      console.info(JSON.stringify({ event: "matchmaking_timeout", game: entry.game, waitMs: Date.now() - queued.joinedAt }));
      send(response, 408, { error: "Nobody joined yet. Try again or invite a friend." });
    }, 25_000);
    response.once("close", () => {
      clearTimeout(expires);
      waiting.delete(response);
    });
  }
  return {
    close() {
      closed = true;
      for (const response of waiting.keys()) send(response, 503, { error: "Server is closing." });
      waiting.clear();
      presence.clear();
      for (const room of rooms.values()) {
        clearTimeout(room.timer);
        clearTimeout(room.expiry);
        for (const viewer of room.viewers) viewer.end();
      }
      rooms.clear();
    },
    async handle(request: IncomingMessage, response: ServerResponse, path: string, owner?: string, username?: string) {
      if (closed) return send(response, 503, { error: "Server is closing." });
      if (request.method === "POST" && path === "/api/matchmaking") return matchmake(request, response, owner, username);
      const widen = /^\/api\/matchmaking\/([a-f0-9-]{36})\/widen$/.exec(path);
      if (request.method === "POST" && widen) {
        const entry = [...waiting].find(([, queued]) => queued.ticket === widen[1] && queued.owner === owner);
        if (!entry) return send(response, 404, { error: "Search is no longer active." });
        const [partner, queued] = entry;
        if (Date.now() - queued.joinedAt < widenDelay) {
          return send(response, 409, { error: "Wait a little longer before widening the search." });
        }
        queued.widened = true;
        pair(partner, queued);
        return send(response, 200, { widened: true });
      }
      const ping = /^\/api\/presence\/([a-f0-9-]{36})$/.exec(path);
      if (request.method === "POST" && ping) {
        const now = Date.now();
        for (const [key, expires] of presence) if (expires <= now) presence.delete(key);
        const key = owner ? "account:" + owner : ping[1];
        if (presence.size < 10000 || presence.has(key)) presence.set(key, now + 45000);
        return send(response, 200, { online: presence.size });
      }

      if (request.method === "POST" && path === "/api/battles") {
        const entry = await readEntry(request);
        if (!entry?.game || entry.game === "four") return send(response, 400, { error: "Choose an available game." });
        if (closed) return send(response, 503, { error: "Server is closing." });
        if (rooms.size >= 100) return send(response, 503, { error: "Too many rooms. Try again later." });
        const { code, room } = createRoom(entry.weights, entry.game, owner, entry.points, username);
        return send(response, 201, { code, seed: room.seed, seat: 0, game: room.catalog?.id });
      }
      const route = /^\/api\/battles\/([A-F0-9]{12})\/(join|events)$/.exec(path);
      const room = route && rooms.get(route[1]);
      if (!room) return send(response, 404, { error: "Battle room not found or expired." });
      if (route[2] === "join" && request.method === "POST") {
        const entry = await readEntry(request);
        if (!entry) return send(response, 400, { error: "Invalid bot model." });
        if (rooms.get(route[1]) !== room) return send(response, 404, { error: "Battle room expired." });
        if (room.models[1]) return send(response, 409, { error: "This battle already has two bots." });
        send(response, 200, { code: route[1], seed: room.seed, seat: 1, game: room.catalog?.id });
        start(room, entry.weights, owner, entry.points, username);
        return;
      }
      if (route[2] === "events" && request.method === "GET") {
        if (room.viewers.size >= 8) return send(response, 503, { error: "Too many viewers." });
        response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no" });
        room.viewers.add(response);
        const heartbeat = setInterval(() => {
          if (response.writableLength > 16_384) response.destroy();
          else response.write(": heartbeat\n\n");
        }, 15_000);
        response.on("close", () => {
          clearInterval(heartbeat);
          room.viewers.delete(response);
        });
        emit(room, response);
        return;
      }
      send(response, 405, { error: "Method not allowed." });
    },
  };
}
