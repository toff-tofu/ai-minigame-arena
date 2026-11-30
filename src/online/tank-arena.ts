import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  actions,
  advance,
  arenas,
  cell,
  chassis,
  perform,
  tier,
  validKit,
  type Action,
  type Flash,
  type Profile,
} from "../game/tanks.ts";
import { tankStore } from "./tank-store.ts";

type Pilot = { owner: string; name: string; profile: Profile };
const spawn = (side: number, p: Profile) => chassis(cell(side ? 16 : 2, 6), p.kit);
function battle(a: Pilot, b: Pilot, now: number) {
  return {
    id: randomUUID(),
    map: randomInt(3),
    pilots: [a, b],
    tanks: [spawn(0, a.profile), spawn(1, b.profile)],
    last: [now, now],
    flash: null as Flash | null,
    end: null as null | { winner: number; reason: string; time: number },
    saved: false,
    saving: false,
    step: 0,
  };
}
type Battle = ReturnType<typeof battle>;
type Ticket = { pilot: Pilot; mode: string; code: string; seen: number; joined: number; widened: boolean };
function range(p: Profile, now: number) {
  return {
    tank: chassis(cell(3, 6), p.kit),
    dummy: chassis(cell(8, 6), []),
    goal: null as null | { action: Action; target: number },
    flash: null as Flash | null,
    seen: now,
  };
}
export function tankArena(store: Awaited<ReturnType<typeof tankStore>>, clock = Date.now) {
  const tickets = new Map<string, Ticket>(),
    active = new Map<string, Battle>(),
    battles = new Set<Battle>(),
    ranges = new Map<string, ReturnType<typeof range>>();
  async function settle(b: Battle) {
    if (!b.end || b.saved || b.saving) return;
    b.saving = true;
    try {
      await Promise.all(
        b.pilots.map((p, i) =>
          store.score(p.owner, {
            id: b.id,
            opponent: b.pilots[1 - i].name,
            arena: arenas[b.map].name,
            outcome: b.end!.winner === -1 ? "draw" : b.end!.winner === i ? "win" : "loss",
            reason: b.end!.reason,
            time: b.end!.time,
          }),
        ),
      );
      b.saved = true;
    } finally {
      b.saving = false;
    }
  }
  function tick() {
    const now = clock();
    for (const [id, t] of tickets) if (now - t.seen > 45000) tickets.delete(id);
    for (const [id, r] of ranges) {
      if (now - r.seen > 300000) {
        ranges.delete(id);
        continue;
      }
      advance(r.tank, r.dummy);
    }
    for (const b of battles) {
      if (!b.end) {
        const idle = b.last.map((t) => now - t >= 60000);
        if (idle.some(Boolean))
          b.end = { winner: idle.every(Boolean) ? -1 : idle[0] ? 1 : 0, reason: "Inactivity", time: now };
        else {
          const i = b.step++ % 2;
          advance(b.tanks[i], b.tanks[1 - i]);
          advance(b.tanks[1 - i], b.tanks[i]);
        }
      }
      if (b.end) {
        if (!b.saved) void settle(b).catch((e) => console.error("Tank result save failed", e.message));
        else if (now - b.end.time > 300000) {
          for (const p of b.pilots) if (active.get(p.owner) === b) active.delete(p.owner);
          battles.delete(b);
        }
      }
    }
  }
  function snapshot(owner: string) {
    const b = active.get(owner),
      t = tickets.get(owner);
    if (!b)
      return {
        queue: t
          ? { mode: t.mode, code: t.code, widened: t.widened, canWiden: clock() - t.joined >= 8000 }
          : null,
      };
    const seat = b.pilots.findIndex((p) => p.owner === owner);
    return {
      battle: {
        id: b.id,
        map: b.map,
        seat,
        tanks: b.tanks,
        flash: b.flash,
        end: b.end,
        saved: b.saved,
        last: b.last,
        players: b.pilots.map((p) => ({ name: p.name, tier: tier(p.profile) })),
        learned: b.pilots[seat].profile.learned,
      },
    };
  }
  function pair(first: Pilot, second: Pilot, now: number) {
    const duel = battle(first, second, now);
    battles.add(duel);
    for (const p of duel.pilots) {
      tickets.delete(p.owner);
      active.set(p.owner, duel);
    }
  }
  function compatible(first: Pilot, second: Ticket, widened: boolean) {
    const gap = Math.abs(tier(first.profile) - tier(second.pilot.profile));
    return second.mode === "random" && (gap <= 1 || (gap <= 3 && widened && second.widened));
  }
  async function command(owner: string, name: string, cmd: string, data: any) {
    const now = clock();
    if (cmd === "state") {
      const t = tickets.get(owner);
      if (t) t.seen = now;
      return { ...snapshot(owner), now };
    }
    if (cmd === "profile") return { profile: await store.get(owner), history: await store.history(owner) };
    const b = active.get(owner);
    if (cmd === "leave") {
      tickets.delete(owner);
      if (b && !b.end)
        b.end = { winner: 1 - b.pilots.findIndex((p) => p.owner === owner), reason: "Concession", time: now };
      if (b) {
        await settle(b);
        active.delete(owner);
      }
      return snapshot(owner);
    }
    if (cmd === "act") {
      if (!b || b.end || data.id !== b.id) throw Error("This duel has ended.");
      const i = b.pilots.findIndex((p) => p.owner === owner);
      if (b.last.some((t) => now - t >= 60000)) {
        tick();
        return snapshot(owner);
      }
      if (!b.pilots[i].profile.learned.includes(data.action))
        throw Error("Practice that command in Training first.");
      const enemy = b.tanks[1 - i];
      const flash = perform(
        data.action,
        data.action === "move" ? data.target : enemy.pos,
        b.tanks[i],
        enemy,
        b.map,
        now,
      );
      if (flash) b.flash = flash;
      b.last[i] = now;
      if (!enemy.hp) {
        b.end = { winner: i, reason: "Hull depleted", time: now };
        await settle(b);
      }
      return snapshot(owner);
    }
    if (cmd === "widen") {
      const t = tickets.get(owner);
      if (!t || t.mode !== "random" || now - t.joined < 8000)
        throw Error("Wait eight seconds before widening your search.");
      t.widened = true;
      const other = [...tickets.values()].find(
        (o) => o !== t && now - o.seen < 45000 && compatible(t.pilot, o, true),
      );
      if (other) pair(other.pilot, t.pilot, now);
      return snapshot(owner);
    }
    const existing = ranges.get(owner);
    if (cmd === "check" && existing && !existing.goal) {
      existing.seen = now;
      return { range: existing, now };
    }
    const profile = await store.get(owner);
    if (active.has(owner) || tickets.has(owner)) throw Error("Leave the queue or finish your duel first.");
    if (cmd === "fit") {
      if (!validKit(data.kit)) throw Error("Fit four nodes within the 8-energy budget.");
      await store.fit(owner, data.kit);
      ranges.delete(owner);
      return { profile: await store.get(owner) };
    }
    if (cmd === "queue") {
      if (
        !profile.learned.includes("move") ||
        !profile.kit.some((p) => (p === "gun" || p === "laser") && profile.learned.includes(p))
      )
        throw Error("Train Move and one fitted weapon before dueling.");
      if (!["random", "friend", "join"].includes(data.mode)) throw Error("Choose a duel mode.");
      const pilot = { owner, name, profile };
      const other = [...tickets.values()].find(
        (t) =>
          now - t.seen < 45000 &&
          (data.mode === "random"
            ? compatible(pilot, t, false)
            : data.mode === "join" && t.mode === "friend" && t.code === data.code?.toUpperCase()),
      );
      if (other) {
        pair(other.pilot, pilot, now);
      } else if (data.mode === "join") throw Error("No open room with that code.");
      else
        tickets.set(owner, {
          pilot,
          mode: data.mode,
          code: data.mode === "friend" ? randomBytes(4).toString("hex").toUpperCase() : "",
          seen: now,
          joined: now,
          widened: false,
        });
      return snapshot(owner);
    }
    if (!["range", "practice", "check"].includes(cmd)) throw Error("Unknown tank action.");
    let r = ranges.get(owner);
    if (!r) {
      r = range(profile, now);
      ranges.set(owner, r);
    }
    r.seen = now;
    if (cmd === "practice") {
      const action = data.action as Action;
      if (!actions.includes(action)) throw Error("Choose a training goal.");
      r.dummy.hp = 100;
      const target = action === "move" ? data.target : r.dummy.pos;
      const flash = perform(action, target, r.tank, r.dummy, 3, now);
      r.goal = { action, target };
      if (flash) r.flash = flash;
    }
    let completed: Action | null = null;
    if (r.goal && (r.goal.action !== "move" || r.tank.pos === r.goal.target)) {
      completed = r.goal.action;
      await store.learn(owner, completed);
      r.goal = null;
    }
    return { range: r, completed, profile: completed ? await store.get(owner) : profile, now };
  }
  return { tick, command };
}
export const guestOwner = (key: string) => "guest:" + createHash("sha256").update(key).digest("hex");
