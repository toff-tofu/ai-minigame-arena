import { ALL } from './bestiary.js';
import { spawnMonster } from './monsters.js';
import { BARGE, QUEST_CLEARINGS, SLUICE, WEBBED_HALL, questDistance } from './quest-adventures.js';
import { QUEST_VIEW_RANGE } from './quest-data.js';
import { insideStronghold } from './quest-sites.js';

const INTERACT = 155;
const UPDATE = 15;
const WAVE_AT = [0.17, 0.46, 0.73];
const RAIDER_TYPES = ['toad', 'mireeye', 'witchling', 'leech', 'lurker'];
const WEB_TYPES = ['skitter', 'creeper', 'gloommoth', 'beetle'];

const routes = BARGE.routes.map((route) => {
  let length = 0;
  const segments = route.path.slice(1).map((to, i) => {
    const from = route.path[i], start = length, size = questDistance(from, to);
    length += size;
    return { from, to, start, size };
  });
  return { ...route, length, segments };
});

const emptySiege = () => ({ freed: null, cut: false, next: 0, visited: 0, sides: new Set() });

function positionOnRoute(route, distance) {
  const { from, to, start, size } = route.segments.find((s) => distance <= s.start + s.size) ?? route.segments.at(-1);
  const f = Math.min(1, (distance - start) / size);
  return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f,
    angle: Math.atan2(to.y - from.y, to.x - from.x) };
}

export class QuestExpeditions {
  constructor(field) {
    this.field = field;
    this.web = emptySiege();
  }

  get tick() { return this.field.world.tick; }

  living(sides) {
    return [...sides].map((side) => this.field.actors[side]).filter((f) => f && f.st !== 'dead');
  }

  remove(sides) {
    for (const side of sides) this.field.remove(side);
  }

  save(squad) {
    const barge = squad.barge;
    if (!barge) return null;
    const { route, distance, hp, wave, away } = barge;
    return { route, distance, hp, wave, away, pending: this.living(barge.sides).map((f) => f.mon.type).concat(barge.pending) };
  }

  restore(squad, saved) {
    if (!saved || squad.passages.has('barge')) return;
    squad.barge = { ...saved, pending: saved.pending ?? [], sides: new Set() };
  }

  boat(barge) {
    if (barge.route < 0) return { ...BARGE.dock, angle: -0.2 };
    return positionOnRoute(routes[barge.route], barge.distance);
  }

  release(squad) {
    if (!squad.barge) return;
    this.remove(squad.barge.sides);
    squad.barge = null;
  }

  reset() {
    this.remove(this.web.sides);
    this.web = emptySiege();
  }

  unlock(squad, id, xp, message) {
    if (squad.passages.has(id)) return;
    squad.passages.add(id);
    squad.xp += xp;
    this.field.onPassageOpened(squad);
    this.field.tell(squad, message);
  }

  action(squad) {
    if (squad.respawnAt || squad.members.every(({ f }) => f.st === 'dead')) return null;
    const options = [];
    const add = (id, label, p, target) => {
      const range = questDistance(squad.center, p);
      if (range <= INTERACT) options.push({ id, label, p, target, range });
    };
    const pair = (id, label, points) => {
      add(id, label, points[0], points[1]);
      add(id, label, points[1], points[0]);
    };
    if (squad.passages.has('barge')) pair('ferry', 'Take the lantern ferry', [BARGE.dock, BARGE.landing]);
    else if (!squad.barge) add('barge', 'Launch the lantern barge', BARGE.dock);
    if (squad.passages.has('sluice')) pair('sluice', 'Cross through the Abbey Sluice', SLUICE.entrances);
    else add('wheel', 'Turn the sluice wheel', SLUICE.wheel);
    if (this.web.freed === null) add('scouts', 'Free the trapped scouts', WEBBED_HALL.scouts);
    else pair('postern', 'Use the scouts’ postern', WEBBED_HALL.postern);
    if (!this.web.cut && !squad.slain.has(WEBBED_HALL.id)) add('winch', 'Cut the web winch', WEBBED_HALL.winch);
    return options.sort((a, b) => a.range - b.range)[0] ?? null;
  }

  interact(squad, id) {
    const action = this.action(squad);
    if (!action || action.id !== id) return false;
    if (action.target) {
      if (squad.lastPassage !== undefined && this.tick - squad.lastPassage < 105) return false;
      if (squad.barge || (squad.hostile && this.tick - squad.feudAt < 600)) return false;
      squad.lastPassage = this.tick;
      this.field.crossPassage(squad, action.target);
      return true;
    }
    switch (id) {
      case 'barge':
        squad.barge = { route: -1, distance: 0, hp: 100, wave: 0, away: 0, sides: new Set(), pending: [] };
        this.field.tell(squad, 'Choose a route at the fork. Stay inside the barge’s lantern light to guide it.');
        break;
      case 'wheel':
        this.unlock(squad, 'sluice', 240, 'The floodgate drains. The Abbey Sluice shortcut is open. +240 XP');
        break;
      case 'scouts':
        this.web.freed = this.tick;
        this.web.visited = this.tick;
        this.field.tell(squad, 'The scouts are loose. Their postern leads into the yard past the front garrison.');
        break;
      case 'winch':
        this.web.cut = true;
        this.web.visited = this.tick;
        this.field.tell(squad, 'The web winch is cut. No more reinforcements can reach the yard.');
        break;
    }
    return true;
  }

  spawn(type, home, spot, delay) {
    const p = this.field.map.place(spot, ALL[type].r + 6);
    const f = spawnMonster(this.field.world, type, p.x, p.y, delay,
      { home, credit: new Map(), tempo: 1.13, pace: 1.13 });
    return f.side;
  }

  spawnBoarders(barge, boat) {
    const armed = this.field.rng.chance(0.5) ? -1 : 1;
    for (const [i, type] of barge.pending.entries()) {
      const angle = boat.angle + armed * (0.65 + (i % 3) * 0.68) + Math.floor(i / 3) * Math.PI;
      const distance = 168 + i % 3 * 59;
      barge.sides.add(this.spawn(type, { ...boat, radius: 490 }, {
        x: boat.x + Math.cos(angle) * distance, y: boat.y + Math.sin(angle) * distance,
      }, 0.45 + i * 0.12));
    }
    barge.pending = [];
  }

  updateBarge(squad) {
    const barge = squad.barge;
    if (!barge) return;
    if (squad.respawnAt) { this.failEscort(squad, 'The barge drifted away after your squad fell.'); return; }
    const boat = this.boat(barge);
    const close = questDistance(squad.center, boat);
    barge.away = close > 530 ? barge.away + UPDATE : 0;
    if (barge.away >= 780) { this.failEscort(squad, 'The barge slipped its mooring. Return to the dock to try again.'); return; }
    if (barge.route < 0) {
      const chosen = routes.findIndex(({ choice }) => questDistance(squad.center, choice) < 100);
      if (chosen >= 0) {
        barge.route = chosen;
        this.field.tell(squad, `Taking the ${routes[chosen].name.toLowerCase()}. Stay inside the lantern light as the barge moves.`);
      }
      return;
    }
    if (barge.pending.length) this.spawnBoarders(barge, boat);
    const enemies = this.living(barge.sides);
    const boarding = enemies.filter((f) => !f.hidden && questDistance(f, boat) < 150).length;
    if (boarding) barge.hp -= boarding * 2.7 * UPDATE / 60;
    if (barge.hp <= 0) { this.failEscort(squad, 'The lantern barge sank. Return to the dock to try again.'); return; }
    const route = routes[barge.route];
    if (close <= BARGE.radius && boarding < 2) barge.distance = Math.min(route.length, barge.distance + route.speed * UPDATE / 60);
    if (barge.wave < WAVE_AT.length && barge.distance >= route.length * WAVE_AT[barge.wave]) {
      barge.pending = Array.from({ length: route.waves[barge.wave++] }, (_, i) =>
        RAIDER_TYPES[(i + barge.wave + (barge.route === 0 ? 1 : 0)) % RAIDER_TYPES.length]);
      this.spawnBoarders(barge, this.boat(barge));
      this.field.tell(squad, 'Boarders! Pull your vessels back into the lantern light to defend the barge.');
    }
    if (barge.distance >= route.length && close <= BARGE.radius && !boarding) {
      this.release(squad);
      this.unlock(squad, 'barge', 420, 'The barge reached the abbey landing. The lantern ferry is open both ways. +420 XP');
    }
  }

  failEscort(squad, message) {
    this.release(squad);
    this.field.tell(squad, message);
  }

  updateSiege() {
    const web = this.web, site = WEBBED_HALL;
    const around = [...this.field.players.values()].filter((s) => !s.respawnAt && questDistance(s.center, site) < 2050);
    if (around.length) web.visited = this.tick;
    else if (this.tick - web.visited > 1500) { this.reset(); return; }
    const commander = this.field.spawns.get('hold:webbed-hall');
    if (web.cut || (commander && !commander.side && commander.next > this.tick)
      || !around.some((s) => !s.slain.has(site.id) && insideStronghold(site, s.center.x, s.center.y))) return;
    if (this.tick < web.next || this.living(web.sides).length >= 5) return;
    if (!web.next) { web.next = this.tick + 420; return; }
    web.next = this.tick + 720;
    const nest = site.nests[Math.floor(this.tick / 720) % site.nests.length];
    for (const [i, type] of WEB_TYPES.entries()) {
      web.sides.add(this.spawn(type, { x: site.x, y: site.y, radius: 1190 },
        { x: nest.x + (i - 1.5) * 72, y: nest.y + (i % 2) * 78 }, 0.32 + i * 0.23));
    }
    for (const side of web.sides) if (!this.field.actors[side]) web.sides.delete(side);
    for (const squad of around) this.field.tell(squad, 'The web winch rattles. More creatures are pouring into the yard.');
  }

  pressure(squad) {
    return !!squad.barge || QUEST_CLEARINGS.some((site) => questDistance(site, squad.center) < site.radius + 75)
      || insideStronghold(WEBBED_HALL, squad.center.x, squad.center.y);
  }

  update() {
    for (const squad of this.field.players.values()) {
      this.updateBarge(squad);
      const pressured = this.pressure(squad);
      for (const { f } of squad.members) {
        f.delve.calmRegen = this.field.world.safeVessel(f) ? 8.5 : pressured ? 0 : 1.35;
      }
    }
    this.updateSiege();
  }

  snapshot(squad) {
    const close = (p, range) => questDistance(squad.center, p) < range;
    const barge = squad.barge;
    const boats = [...this.field.players.values()].flatMap((party) => {
      if (!party.barge) return [];
      const p = this.boat(party.barge);
      return close(p, QUEST_VIEW_RANGE) ? [[party.id, Math.round(p.x), Math.round(p.y), p.angle, Math.ceil(party.barge.hp)]] : [];
    });
    const [clearing] = QUEST_CLEARINGS.filter((site) => close(site, 1550)).sort((a, b) =>
      questDistance(squad.center, a) - questDistance(squad.center, b));
    const action = this.action(squad);
    const webNearby = close(WEBBED_HALL, 2300);
    return {
      boats, passages: [...squad.passages],
      ...(action && { action: { id: action.id, label: action.label, x: action.p.x, y: action.p.y } }),
      ...(barge && { escort: { route: barge.route, hp: Math.ceil(barge.hp), away: barge.away > 0,
        progress: barge.route < 0 ? 0 : Math.floor(100 * barge.distance / routes[barge.route].length) } }),
      ...(webNearby && { web: { freed: this.web.freed === null ? null : Math.min(1, (this.tick - this.web.freed) / 175),
        cut: this.web.cut, cleared: squad.slain.has(WEBBED_HALL.id) } }),
      ...(clearing && { clearing: clearing.id }),
    };
  }
}
