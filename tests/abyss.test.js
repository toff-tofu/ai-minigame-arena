// The abyss kit (levels 92 to 200): every item has a rule of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, applyDamage } from '../public/js/sim/sim.js';
import { WEAPONS, SPELLS, CLOAKS, UNLOCKS, spellKind, weaponArt, cloakArt } from '../public/js/sim/constants.js';
import { ABYSS_WEAPON, ABYSS_SPELL } from '../public/js/sim/abyss.js';
import { packStatus, unpackStatus, freshStatus } from '../public/js/sim/arcana.js';

const ABYSS = UNLOCKS.filter((u) => u.level > 90).flatMap((u) => u.items);
const of = (kind) => ABYSS.filter(([k]) => k === kind).map(([, v]) => v);

function world(fighters, extra = {}) {
  return createWorld({
    fighters: fighters.map((f, i) => ({ name: `F${i}`, hp: 2000, aim: f.x > 0 ? Math.PI : 0, ...f, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth', ...f.loadout } })),
    seed: 9, hitstop: false, ...extra,
  });
}
function run(w, ticks, act0 = {}, act1 = {}) {
  const seen = {};
  for (let t = 0; t < ticks; t++) {
    const A = w.fighters[0], B = w.fighters[1];
    const ang = Math.atan2(B.y - A.y, B.x - A.x);
    const a = typeof act0 === 'function' ? act0(t, ang) : { aimAt: ang, ...act0 };
    const b = typeof act1 === 'function' ? act1(t) : act1;
    for (const e of step(w, [a, b])) (seen[e.type] ||= []).push(e);
  }
  return seen;
}

test('no abyss item borrows an older item: each has its own art, rule and handler', () => {
  for (const id of of('weapon')) {
    assert.ok(!WEAPONS[id].base, id);
    assert.equal(weaponArt(id), id);
    assert.ok(ABYSS_WEAPON[WEAPONS[id].special], `${id} has a handler`);
  }
  assert.equal(new Set(of('weapon').map((id) => WEAPONS[id].special)).size, of('weapon').length, 'every abyss weapon has its own special');
  for (const id of of('spell')) { assert.equal(spellKind(id), id); assert.ok(ABYSS_SPELL[id], id); }
  for (const id of of('cloak')) { assert.equal(cloakArt(id), id); assert.ok(CLOAKS[id][id], `${id} carries its own rule`); }
  assert.equal(new Set(of('cloak').map((id) => CLOAKS[id].fx)).size, 20);
  const throwers = of('weapon').filter((id) => WEAPONS[id].lob);
  assert.ok(throwers.length >= 4, 'at least two new throwers besides the star sling');
});

// What each abyss weapon and spell must visibly do in a plain bout.
const SIGNS = {
  bonesaw: 'sawBite', gaff: 'gaffKick', thurible: 'emberFlare', starsling: 'starLand', wardrum: 'drumBeat', trident: 'rodStrike', scorpion: 'toxBurst',
  sunglaive: 'sunPark', tombdoor: 'doorKick', moonchain: 'moonBind', nightmaul: 'leapLand', hexlantern: 'hexClose', bonebow: 'arrowHit', twinmoon: 'eclipse',
  graveanchor: 'heave', estoc: 'guardUp', widow: 'webSpin', briar: 'briarBurst', morningstar: 'fling', prism: 'prismRays', frogjar: 'frogLand', tarpot: 'tarBurst', antnest: 'antBite',
  sunbeam: 'sunbeam', rootburst: 'uplift', comet: 'cometHit', swarm: 'swarmOut', chainsnare: 'snareLay', sanctuary: 'sanctRise', glacier: 'glacier',
  shadowswap: 'shadeSwap', idol: 'idolRise', silence: 'deadAir', blackhole: 'holeClose', timeloop: 'loopSwing', starburst: 'constellation', bloodtie: 'tie',
  bramble: 'brambleStart', oath: 'oathSworn', phase: 'riftSnap', starfall: 'starImpact', tempest: 'caught',
};
test('every abyss weapon and spell does its own thing in a bout', () => {
  for (const kind of ['weapon', 'spell']) for (const id of of(kind)) {
    const far = kind === 'weapon' && WEAPONS[id].ranged;
    const w = world([{ x: far ? -150 : -60, y: 0, loadout: { [kind]: id } }, { x: far ? 150 : 60, y: 0 }], { arena: 'crypt' });
    const seen = run(w, 900, (t, ang) => {
      const A = w.fighters[0], B = w.fighters[1], d = Math.hypot(B.x - A.x, B.y - A.y), chase = !far && t % 200 < 150;
      return { aimAt: ang, mx: chase ? Math.cos(ang) : d < 120 ? -Math.cos(ang) : 0, my: chase ? Math.sin(ang) : 0, attack: kind === 'weapon' || t % 60 < 20, cast: kind === 'spell', ...(id === 'bonebow' ? { attack: t % 80 < 70 } : {}) };
    }, (t) => ({ attack: t % 50 < 10, cast: t % 90 === 45, mx: Math.sin(t / 40), my: Math.cos(t / 50) }));
    for (const f of w.fighters) assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.x), `${id} keeps numbers finite`);
    assert.ok(seen[SIGNS[id]], `${id} shows ${SIGNS[id]} (saw ${Object.keys(seen).join(' ')})`);
  }
});

test('a lobbed throw sails over a wall that stops arrows', () => {
  const w = world([{ x: -150, y: 0, loadout: { weapon: 'tarpot' } }, { x: 150, y: 0 }]);
  w.walls.push({ owner: 1, x1: 0, y1: -200, x2: 0, y2: 200, len: 400, thick: 24, t: 0, life: 99, id: 1 });
  const seen = run(w, 200, { attack: true });
  assert.ok(seen.tarBurst?.some((e) => e.x > 60), 'the tar lands beyond the wall');
  assert.ok(w.fighters[1].hp < 2000);
});

test('the gaff hauls the thrower to the foe it hooks', () => {
  const w = world([{ x: -150, y: 0, loadout: { weapon: 'gaff' } }, { x: 150, y: 0 }]);
  run(w, 50, { attack: true });
  assert.ok(w.fighters[0].x > 60, `the thrower flew in (x ${Math.round(w.fighters[0].x)})`);
});

test('the estoc\'s guard blunts a blow and answers with a riposte', () => {
  const w = world([{ x: -30, y: 0, loadout: { weapon: 'estoc' } }, { x: 30, y: 0 }]);
  run(w, 6, { attack: true });
  const t = w.fighters[0], foe = w.fighters[1];
  assert.ok(t.parryT > 0);
  applyDamage(w, t, foe, 20, 1, 0, 0, 0, 'melee');
  assert.ok(Math.abs(t.hp - (2000 - 20 * WEAPONS.estoc.parry.keep)) < 0.01, 'the blow loses most of its bite');
  const seen = run(w, 10);
  assert.ok(seen.riposte && foe.hp < 2000, 'the riposte lands');
});

test('a sanctuary holds hurt back, and half of it comes due after leaving', () => {
  const w = world([{ x: 0, y: 0, loadout: { spell: 'sanctuary' } }, { x: 300, y: 0 }]);
  run(w, 40, { cast: true });
  const f = w.fighters[0];
  applyDamage(w, f, w.fighters[1], 40, 0, 0, 0, 0, 'melee');
  assert.equal(f.hp, 2000, 'nothing lands while inside');
  f.x = 400; run(w, 400);
  assert.ok(Math.abs(f.hp - (2000 - 40 * SPELLS.sanctuary.keep)) < 0.5, `half comes due (${f.hp})`);
});

test('nobody can stay sheltered by chaining sanctuaries', () => {
  // The caster has endless spirit and recasts at every chance, and so does an ally beside it.
  const w = world([{ x: 0, y: 0, team: 0, loadout: { spell: 'sanctuary', cloak: 'echo' } }, { x: 30, y: 0, team: 0, loadout: { spell: 'sanctuary', cloak: 'echo' } }, { x: 400, y: 0, team: 1 }]);
  const f = w.fighters[0];
  let run = 0, longest = 0, safe = 0;
  for (let t = 0; t < 60 * 60; t++) {
    for (const x of w.fighters) x.spirit = 100;
    step(w, w.fighters.map((x) => ({ cast: x.team === 0 })));
    if (f.sanctT > 0) { run += 1; safe += 1; longest = Math.max(longest, run); } else run = 0;
  }
  assert.ok(longest > 60 && longest <= SPELLS.sanctuary.life * 60 + 2, `sheltered for ${longest} steps in a row`);
  assert.ok(safe < 60 * 60 * 0.4, `sheltered for ${safe} of 3600 steps`);
});

test('a blood tie pulls health from the healthier foe until they are even', () => {
  const w = world([{ x: 0, y: 0, hp: 400, loadout: { spell: 'bloodtie' } }, { x: 150, y: 0, hp: 400 }]);
  w.fighters[0].hp = 100;
  run(w, 330, { cast: true });
  const [a, b] = w.fighters;
  assert.ok(a.hp > 100 && b.hp < 400, `${a.hp} ${b.hp}`);
});

test('abyss cloaks bend their rules', () => {
  // Lich: spirit pays for half the hurt.
  let w = world([{ x: 0, y: 0, loadout: { cloak: 'lich' } }, { x: 200, y: 0 }]);
  let f = w.fighters[0]; f.spirit = 100;
  applyDamage(w, f, w.fighters[1], 20, 0, 0, 0, 0, 'melee');
  assert.equal(f.hp, 1990); assert.equal(f.spirit, 80);
  // Crypt: the gravestone holds it up.
  w = world([{ x: 0, y: 0, hp: 200, loadout: { cloak: 'crypt' } }, { x: 200, y: 0 }]);
  f = w.fighters[0];
  applyDamage(w, f, w.fighters[1], 170, 0, 0, 0, 0, 'melee');
  applyDamage(w, f, w.fighters[1], 170, 0, 0, 0, 0, 'melee');
  assert.equal(f.hp, 1); assert.notEqual(f.st, 'dead');
  // Eclipse: spirit becomes health once.
  w = world([{ x: 0, y: 0, hp: 200, loadout: { cloak: 'eclipse' } }, { x: 200, y: 0 }]);
  f = w.fighters[0]; f.spirit = 50;
  applyDamage(w, f, w.fighters[1], 150, 0, 0, 0, 0, 'melee');
  assert.equal(f.hp, 50 + 50 * CLOAKS.eclipse.eclipse.rate); assert.equal(f.spirit, 0);
  // Saint: a big blow heals instead.
  w = world([{ x: 0, y: 0, hp: 200, loadout: { cloak: 'saint' } }, { x: 200, y: 0 }]);
  f = w.fighters[0]; f.hp = 100;
  applyDamage(w, f, w.fighters[1], 30, 0, 0, 0, 0, 'melee');
  assert.equal(f.hp, 130);
  // Tortoise: blows from behind barely hurt.
  w = world([{ x: 0, y: 0, aim: 0, loadout: { cloak: 'tortoise' } }, { x: -60, y: 0 }]);
  f = w.fighters[0];
  applyDamage(w, f, w.fighters[1], 20, 1, 0, 0, 0, 'melee');
  assert.equal(f.hp, 2000 - 20 * CLOAKS.tortoise.tortoise.back);
  // Echo veil: every spell comes twice.
  w = world([{ x: -60, y: 0, loadout: { cloak: 'echoveil', spell: 'blast' } }, { x: 60, y: 0 }]);
  const seen = run(w, 120, (t, ang) => ({ aimAt: ang, cast: t === 0 }));
  assert.equal(seen.blast.length, 2); assert.ok(seen.spellEcho);
  // Wraith: a faded wraith is sensed where it was.
  w = world([{ x: 0, y: 0, loadout: { cloak: 'wraith' } }, { x: 200, y: 0 }]);
  run(w, 200, {});
  assert.equal(w.fighters[0].fadeK, 1);
});

test('dead silence uses its own numbers, not those of an older spell', () => {
  const w = world([{ x: -80, y: 0, loadout: { spell: 'silence' } }, { x: 80, y: 0 }]);
  run(w, 40, { cast: true });
  assert.ok(w.fighters[1].silenceT > 0 && w.fighters[0].silenceT > 0, 'everyone in the dome is silenced, the caster too');
});

test('abyss conditions ride the network status', () => {
  const f = { ...freshStatus(), emberN: 3, hexN: 2, coins: 4, fadeK: 1, rodOut: true, tether: null };
  const g = { ...freshStatus() };
  unpackStatus(g, packStatus(f));
  assert.equal(g.emberN, 3); assert.equal(g.hexN, 2); assert.equal(g.coins, 4); assert.equal(g.fadeK, 1); assert.equal(g.rodOut, true);
});

test('a thrown weapon staggers up close, but cannot pin a vessel from afar', () => {
  const stunAt = (x) => {
    const w = world([{ x: 0, y: 0, loadout: { weapon: 'bow' } }, { x, y: 0 }]);
    let most = 0;
    for (let t = 0; t < 90; t++) { step(w, [{ attack: true }, {}]); most = Math.max(most, w.fighters[1].stun); }
    return most;
  };
  assert.ok(stunAt(300) > 0 && stunAt(300) < stunAt(90) * 0.6, `${stunAt(300)} from afar, ${stunAt(90)} up close`);
});
