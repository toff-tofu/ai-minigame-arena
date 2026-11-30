import test from "node:test";
import assert from "node:assert/strict";
import {
  advance,
  arenas,
  cell,
  chassis,
  distance,
  fresh,
  pathTo,
  perform,
  skill,
  validKit,
} from "../src/game/tanks.ts";
import { tankArena } from "../src/online/tank-arena.ts";
import { tankStore } from "../src/online/tank-store.ts";

test("nodes enforce the power budget and movement routes around cover", () => {
  assert.ok(validKit(["gun", "gun", "shield", null]));
  assert.ok(!validKit(["laser", "gun", "shield", null]));
  assert.ok(!validKit(["constructor", null, null, null]));
  for (const map of arenas) {
    const route = pathTo(cell(2, 6), cell(16, 6), map.walls);
    assert.equal(route.at(-1), cell(16, 6));
    route.forEach((p, i) => {
      assert.ok(!map.walls.includes(p));
      assert.equal(distance(p, i ? route[i - 1] : cell(2, 6)), 1);
    });
  }
});
test("range, cover, cooldown and shields affect actual damage", () => {
  const a = chassis(cell(4, 6), ["laser", "gun"]),
    b = chassis(cell(10, 6), ["shield"]);
  assert.throws(() => perform("gun", b.pos, a, b, 0, 1000), /clear line/);
  b.pos = cell(11, 6);
  assert.throws(() => perform("gun", b.pos, a, b, 3, 1000), /closer/);
  perform("shield", a.pos, b, a, 3, 1000);
  perform("laser", b.pos, a, b, 3, 1000);
  assert.equal(b.hp, 93);
  assert.throws(() => perform("laser", b.pos, a, b, 3, 1001), /recharging/);
  perform("laser", b.pos, a, b, 3, 4100);
  assert.equal(b.hp, 81);
  a.path = [b.pos];
  advance(a, b);
  assert.equal(a.pos, cell(4, 6));
});

async function fixture() {
  let now = 100000;
  const store = await tankStore(),
    service = tankArena(store, () => now);
  const cmd = (id: string, cmd: string, data: any = {}) => service.command(id, id, cmd, data) as Promise<any>;
  const step = (ms: number) => {
    now += ms;
    service.tick();
  };
  async function train(id: string) {
    await cmd(id, "practice", { action: "move", target: cell(4, 6) });
    step(250);
    assert.equal((await cmd(id, "check")).completed, "move");
    assert.equal((await cmd(id, "practice", { action: "gun" })).completed, "gun");
  }
  return { cmd, step, train };
}
test("training unlocks commands, friend duel applies AFK once, history survives leaving", async () => {
  const { cmd, step, train } = await fixture();
  await assert.rejects(cmd("A", "queue", { mode: "friend" }), /Train Move/);
  await train("A");
  await train("B");
  const { queue } = await cmd("A", "queue", { mode: "friend" });
  const { battle: b } = await cmd("B", "queue", { mode: "join", code: queue.code.toLowerCase() });
  assert.equal(b.tanks[0].hp, 100);
  assert.deepEqual(
    b.players.map((p: any) => p.name),
    ["A", "B"],
  );
  await assert.rejects(cmd("A", "act", { id: b.id, action: "laser" }), /Practice/);
  step(59000);
  await cmd("B", "act", { id: b.id, action: "move", target: cell(15, 6) });
  step(1000);
  await new Promise((r) => setImmediate(r));
  assert.equal((await cmd("A", "state")).battle.end.winner, 1);
  for (const id of ["A", "B"]) {
    await cmd(id, "leave");
    const r = await cmd(id, "profile");
    assert.equal(r.profile.xp, 1);
    assert.equal(r.history.length, 1);
    assert.equal(skill(r.profile), id === "A" ? 0 : 100);
  }
});
test("random matchmaking and damage victory use the same authoritative state", async () => {
  const { cmd, step, train } = await fixture();
  await train("A");
  await train("B");
  await cmd("A", "queue", { mode: "random" });
  const { battle: b } = await cmd("B", "queue", { mode: "random" });
  await cmd("A", "act", { id: b.id, action: "move", target: cell(15, 6) });
  for (let i = 0; i < 35; i++) step(250);
  for (let i = 0; i < 5; i++) {
    await cmd("A", "act", { id: b.id, action: "gun" });
    step(1500);
  }
  const result = (await cmd("B", "state")).battle;
  assert.equal(result.tanks[1].hp, 0);
  assert.equal(result.end.winner, 0);
  assert.equal(result.end.reason, "Hull depleted");
  assert.equal((await cmd("A", "profile")).profile.xp, 1);
});
