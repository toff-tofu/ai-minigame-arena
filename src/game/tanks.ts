// All distances are grid cells. Both the training range and online server use these rules.
export const width = 19,
  height = 13,
  capacity = 8;
export const parts = {
  gun: {
    name: "Pulse gun",
    cost: 3,
    range: 6,
    damage: 20,
    description: "20 damage within 6 cells. Fires every 1.5 seconds.",
  },
  laser: {
    name: "Arc laser",
    cost: 4,
    range: 10,
    damage: 12,
    description: "12 damage within 10 cells. Fires every second.",
  },
  shield: {
    name: "Shield coil",
    cost: 2,
    range: 0,
    damage: 0,
    description: "Guard for 3 seconds. Each coil absorbs 40% of incoming damage, up to 80%.",
  },
} as const;
export type Part = keyof typeof parts;
export type Action = "move" | Part;
export const actions: Action[] = ["move", "gun", "laser", "shield"];
export type Kit = (Part | null)[];
export type Profile = {
  kit: Kit;
  learned: Action[];
  xp: number;
  wins: number;
  losses: number;
  draws: number;
};
export function fresh(): Profile {
  return { kit: ["gun", null, null, null], learned: [], xp: 0, wins: 0, losses: 0, draws: 0 };
}
export function energy(kit: Kit) {
  return kit.reduce((sum, p) => sum + (p ? parts[p].cost : 0), 0);
}
export function validKit(value: unknown): value is Kit {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((p) => p === null || (typeof p === "string" && Object.hasOwn(parts, p))) &&
    energy(value) <= capacity
  );
}
export function skill(p: Profile) {
  return Math.round((100 * (p.wins + p.draws / 2)) / Math.max(1, p.wins + p.draws + p.losses));
}
export function tier(p: Profile) {
  return Math.min(10, 1 + Math.floor(p.xp / 100));
}
function blocks(...rects: number[][]) {
  return rects.flatMap(([x, y, w, h]) =>
    Array.from({ length: w * h }, (_, i) => x + (i % w) + (y + Math.floor(i / w)) * width),
  );
}
export const arenas = [
  { name: "Relay Yard", walls: blocks([5, 2, 2, 3], [12, 8, 2, 3], [9, 5, 1, 3]) },
  { name: "Split Circuit", walls: blocks([4, 4, 4, 1], [11, 8, 4, 1], [8, 1, 1, 3], [10, 9, 1, 3]) },
  { name: "Signal Vault", walls: blocks([6, 3, 2, 2], [11, 3, 2, 2], [6, 8, 2, 2], [11, 8, 2, 2]) },
  { name: "Calibration Range", walls: blocks([7, 3, 1, 2], [7, 8, 1, 2]) },
];
export const cell = (x: number, y: number) => x + y * width;
export function distance(a: number, b: number) {
  return Math.hypot((a % width) - (b % width), Math.floor(a / width) - Math.floor(b / width));
}
export function clearLine(a: number, b: number, walls: number[]) {
  const x = a % width,
    y = Math.floor(a / width),
    dx = (b % width) - x,
    dy = Math.floor(b / width) - y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
  for (let i = 1; i < steps; i++)
    if (walls.includes(cell(Math.round(x + (dx * i) / steps), Math.round(y + (dy * i) / steps))))
      return false;
  return true;
}
export function pathTo(from: number, target: number, blocked: number[]) {
  if (!Number.isInteger(target) || target < 0 || target >= width * height || blocked.includes(target))
    return [];
  const queue = [from],
    prev = new Map([[from, -1]]);
  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i];
    if (pos === target) {
      const path: number[] = [];
      for (let n = pos; n !== from; n = prev.get(n)!) path.push(n);
      return path.reverse();
    }
    for (const next of [pos + 1, pos - 1, pos + width, pos - width]) {
      if (
        next < 0 ||
        next >= width * height ||
        distance(pos, next) !== 1 ||
        prev.has(next) ||
        blocked.includes(next)
      )
        continue;
      prev.set(next, pos);
      queue.push(next);
    }
  }
  return [];
}
export function chassis(pos: number, kit: Kit) {
  return {
    pos,
    kit: [...kit],
    hp: 100,
    guardUntil: 0,
    ready: { gun: 0, laser: 0, shield: 0 },
    path: [] as number[],
    face: 0,
  };
}
export type Tank = ReturnType<typeof chassis>;
export type Flash = { from: number; to: number; kind: Part; at: number };
export function perform(
  action: Action,
  target: number,
  self: Tank,
  enemy: Tank,
  map: number,
  now: number,
): Flash | undefined {
  const walls = arenas[map].walls;
  if (action === "move") {
    const path = pathTo(self.pos, target, [...walls, enemy.pos]);
    if (!path.length) throw Error("Choose a reachable empty cell.");
    self.path = path;
    return;
  }
  const count = self.kit.filter((p) => p === action).length;
  if (!count) throw Error("Fit this component in the hangar first.");
  if (now < self.ready[action]) throw Error("Component is recharging.");
  if (action === "shield") {
    self.guardUntil = now + 3000;
    self.ready.shield = now + 6500;
    return { from: self.pos, to: self.pos, kind: action, at: now };
  }
  if (target !== enemy.pos) throw Error("Select the opposing tank.");
  if (distance(self.pos, enemy.pos) > parts[action].range || !clearLine(self.pos, enemy.pos, walls))
    throw Error("Move closer or find a clear line of fire.");
  self.face = Math.atan2(
    Math.floor(enemy.pos / width) - Math.floor(self.pos / width),
    (enemy.pos % width) - (self.pos % width),
  );
  const reduction =
    now < enemy.guardUntil ? Math.min(0.8, 0.4 * enemy.kit.filter((p) => p === "shield").length) : 0;
  enemy.hp = Math.max(0, enemy.hp - Math.round(parts[action].damage * count * (1 - reduction)));
  self.ready[action] = now + (action === "gun" ? 1500 : 1000);
  return { from: self.pos, to: enemy.pos, kind: action, at: now };
}
export function advance(self: Tank, enemy: Tank) {
  const next = self.path.shift();
  if (next === undefined) return;
  if (next === enemy.pos) {
    self.path = [];
    return;
  }
  self.face = Math.atan2(
    Math.floor(next / width) - Math.floor(self.pos / width),
    (next % width) - (self.pos % width),
  );
  self.pos = next;
}
