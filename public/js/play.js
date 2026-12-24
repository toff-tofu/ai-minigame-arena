// A page that needs no account: watch a replay (?watch=) or fight a friend's bot (?duel=).

import { Arena } from './render/arena.js';
import { portrait, idlePose, drawVessel, WISP } from './render/art.js';
import { initAudio } from './audio.js';
import { Match, viewFromSnapshot } from './sim/match.js';
import { decodeParams } from './sim/brain.js';
import { Autopilot } from './sim/planner.js';
import { ARENAS, FIGHT, MAX_HP, USUAL_CARD, cardTarget } from './sim/constants.js';
import { $, el, heartsHTML, lobbyCard, renderCommandCards, toast } from './ui/widgets.js';

const query = new URLSearchParams(location.search);
const embedded = query.has('embed');
$('#play-top').hidden = embedded;
document.body.classList.toggle('embed', embedded);
const card = $('#play-card');
const arena = new Arena($('#ring'), { labels: false, aimLines: false, mine: 0, maxZoom: 1.6 });
window.addEventListener('resize', () => arena.resize());
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => initAudio(), { once: true });

let vessels = [], view = null, tick = null;
const teamOf = (i) => vessels[i].team ?? i;

function show(...nodes) {
  card.replaceChildren(...nodes.filter(Boolean));
  card.hidden = !nodes.length;
}

function buildHud() {
  const hosts = [$('#hud-me'), $('#hud-foe')];
  for (const h of hosts) h.replaceChildren();
  const units = vessels.map((v, i) => {
    const unit = el('div', { class: 'hud-unit' },
      el('div', { class: 'hud-portrait' }, portrait(v.look, v.loadout, 64, 64, { scale: 0.95, feet: -8, weapon: false })),
      el('div', { class: 'hud-name', text: v.name }, v.owner ? el('span', { class: 'owner hud-owner', text: v.owner }) : null, v.title ? el('span', { class: 'owner hud-owner title', text: v.title }) : null),
      el('div', { class: 'hearts' }), el('div', { class: 'spirit' }, el('i')), el('div', { class: 'hud-card' }));
    hosts[teamOf(i) === teamOf(0) ? 0 : 1].append(unit);
    return unit;
  });
  hosts.forEach((h) => { h.classList.toggle('pair', h.children.length === 2); h.classList.toggle('crowd', h.children.length > 2); });
  const last = [];
  $('#match').hidden = false;
  return (timeLeft) => {
    view.fighters.forEach((f, i) => {
      const hp = Math.max(0, Math.round(f.hp)), max = vessels[i].maxHp || MAX_HP;
      if (hp !== last[i]) {
        last[i] = hp;
        $('.hearts', units[i]).innerHTML = heartsHTML(hp, max, teamOf(i) === teamOf(0) ? '#e0a22e' : '#c4263d');
        units[i].classList.toggle('down', hp <= 0);
      }
      $('.spirit i', units[i]).style.width = `${Math.max(0, Math.min(100, f.spirit))}%`;
      $('.hud-card', units[i]).textContent = vessels[i].cards?.[f.cmd]?.name ?? USUAL_CARD.name;
    });
    $('#clock').textContent = Math.ceil(timeLeft);
  };
}

function stage(world, arenaId) {
  view = world;
  arena.opts.cardNames = vessels.map((v) => (v.cards || []).map((c) => c.name));
  arena.opts.cardSigils = vessels.map((v) => (v.cards || []).map((c) => c.sigil));
  arena.opts.labels = vessels.length > 2;
  arena.setArena(arenaId || 'grove');
  arena.setWorld(view);
  arena.resize();
  arena.reset(true);
}

let previous = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - previous) / 1000);
  previous = now;
  try { tick?.(dt); } catch (err) { console.error(err); tick = null; }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- replays

const nameOf = (v) => (v.owner && v.owner !== v.name ? `${v.name} (${v.owner})` : v.name);
function outcome(tape) {
  const side = (win) => tape.vessels.filter((v, i) => ((v.team ?? i) === tape.result.winner) === win).map(nameOf).join(' and ');
  return tape.result.winner < 0 ? `${tape.vessels.map(nameOf).join(' and ')} drew` : `${side(true)} beat ${side(false)}`;
}

function watch(tape) {
  const { frames } = tape;
  vessels = tape.vessels;
  document.title = `${outcome(tape)} · Skirry`;
  const fresh = () => viewFromSnapshot(frames[0][1], vessels, null, tape.arena);
  stage(fresh(), tape.arena);
  const paintHud = buildHud();
  const length = frames.at(-1)[0] / 1000;
  const seek = $('#play-seek'), toggle = $('#play-toggle'), speed = $('#play-speed'), clip = $('#play-clip');
  let t = 0, at = 0, paused = false, rate = 1, recording = null;
  $('#play-bar').hidden = false;
  show();

  const target = () => { for (const f of view.fighters) { f.tx = f.x; f.ty = f.y; f.taim = f.aim; } };
  target();
  function advance(quiet) {
    const [, snap, events] = frames[++at];
    const before = view.fighters.map((f) => [f.x, f.y, f.aim]);
    viewFromSnapshot(snap, vessels, view);
    if (!quiet && events.length) arena.onEvents(events);
    target();
    if (!quiet) view.fighters.forEach((f, i) => {
      const [x, y, aim] = before[i];
      if (Math.hypot(f.x - x, f.y - y) < 140) { f.x = x; f.y = y; f.aim = aim; }
    });
  }
  function jump(to) {
    t = Math.max(0, Math.min(length, to));
    at = 0;
    view = fresh();
    target();
    while (at < frames.length - 1 && frames[at + 1][0] / 1000 <= t) advance(true);
    arena.setWorld(view);
    arena.reset(true);
  }
  const setPaused = (on) => { paused = on; toggle.textContent = t >= length ? 'Again' : on ? 'Play' : 'Pause'; };
  toggle.addEventListener('click', () => { if (t >= length) { jump(0); setPaused(false); } else setPaused(!paused); });
  seek.addEventListener('input', () => { jump(seek.value / 1000 * length); setPaused(paused); });
  speed.addEventListener('click', () => { rate = { 1: 2, 2: 0.5, 0.5: 1 }[rate]; speed.textContent = `${rate}×`; });

  // Replays the last seconds while recording them, with the result written underneath.
  clip.addEventListener('click', () => {
    if (recording) return;
    const type = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((x) => globalThis.MediaRecorder?.isTypeSupported(x));
    if (!type) { toast('This browser cannot save clips.'); return; }
    const out = el('canvas', { width: 960, height: 600 }), g = out.getContext('2d');
    const paint = () => {
      const src = $('#ring'), k = Math.max(960 / src.width, 540 / src.height), w = 960 / k, h = 540 / k;
      g.fillStyle = '#19121f'; g.fillRect(0, 0, 960, 600);
      g.drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, 960, 540);
      g.fillStyle = '#ead7b2'; g.font = '700 24px "Alegreya Sans", sans-serif'; g.textBaseline = 'middle';
      g.fillText(outcome(tape), 20, 571, 780);
      g.fillStyle = '#f0b23a'; g.textAlign = 'right'; g.font = '900 32px "Grenze Gotisch", serif'; g.fillText('Skirry', 940, 571); g.textAlign = 'left';
    };
    paint();
    const media = new MediaRecorder(out.captureStream(30), { mimeType: type, videoBitsPerSecond: 5_000_000 }), parts = [];
    media.ondataavailable = (e) => parts.push(e.data);
    media.onstop = () => {
      const url = URL.createObjectURL(new Blob(parts, { type }));
      const a = el('a', { href: url, download: `skirry-${vessels[0].name}.${type.includes('mp4') ? 'mp4' : 'webm'}` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      clip.textContent = 'Save clip';
      clip.disabled = false;
    };
    recording = { paint, stop: () => { recording = null; media.stop(); } };
    clip.disabled = true;
    clip.textContent = 'Recording';
    rate = 1; speed.textContent = '1×';
    jump(length - 8);
    setPaused(false);
    media.start();
  });

  tick = (dt) => {
    if (!paused && t < length) {
      t = Math.min(length, t + dt * rate);
      while (at < frames.length - 1 && frames[at + 1][0] / 1000 <= t) advance(false);
      seek.value = t / length * 1000;
      if (t >= length) setPaused(true);
    }
    const k = Math.min(1, dt * 18);
    for (const f of view.fighters) {
      f.x += (f.tx - f.x) * k; f.y += (f.ty - f.y) * k;
      f.aim += Math.atan2(Math.sin(f.taim - f.aim), Math.cos(f.taim - f.aim)) * k;
    }
    paintHud(view.timeLeft);
    arena.frame(paused && t < length ? 0 : dt);
    recording?.paint();
    if (recording && t >= length) recording.stop();
  };
}

// ---------------------------------------------------------------- a friend's bot

function duel({ vessel, owner, title, wins, losses }, house) {
  const params = decodeParams(vessel.params);
  if (!params) throw new Error('Unreadable bot');
  const foe = { ...vessel, owner, title, params, team: 1 };
  document.title = `Can you beat ${vessel.name}? · Skirry`;
  let pick = house[0];

  function intro() {
    tick = null;
    $('#match').hidden = true;
    const list = el('div', { class: 'lobby-cards', role: 'radiogroup', 'aria-label': 'Your fighter' });
    const cards = house.map((r) => {
      const b = lobbyCard({
        label: r.name, note: r.blurb, accent: WISP, selected: r === pick, title: r.blurb,
        art: (ctx, size) => { const p = idlePose(r.look, r.loadout, 0.7, 1); p.blink = false; const k = size / 80; ctx.translate(0, size * 0.52); ctx.scale(k, k); drawVessel(ctx, p, 1.7); },
        onClick: () => { pick = r; cards.forEach((c, i) => c.setSelected(house[i] === r)); },
      });
      return b;
    });
    list.append(...cards);
    show(portrait(foe.look, foe.loadout, 120, 120, { scale: 1.5, feet: 2 }),
      el('h1', { text: `Can you beat ${foe.name}?` }),
      el('p', { text: `${owner} trained ${foe.name}${title ? `, ${title},` : ''} to fight on its own. ${wins + losses ? `It has won ${wins} and lost ${losses}. ` : ''}Pick a fighter and call its cards.` }),
      list, el('button', { type: 'button', class: 'btn btn-primary btn-big', text: 'Fight', onclick: fight }));
  }

  function fight() {
    const me = { name: pick.name, look: pick.look, loadout: pick.loadout, cards: pick.cards, rules: pick.rules, params: decodeParams(pick.params), team: 0 };
    vessels = [me, foe];
    const match = new Match({ vessels, seed: (Math.random() * 1e9) | 0, arena: ARENAS[Math.floor(Math.random() * ARENAS.length)].id });
    stage(match.world, match.arena);
    const paintHud = buildHud();
    const pilots = [new Autopilot(), new Autopilot()];
    let manual = 0, after = 2.4;
    show();
    // Cards that need a chosen place go to the center here, to keep one click enough.
    const call = (i) => { manual = 8; match.setCommand(0, i === match.world.fighters[0].cmd ? -1 : i, 0, 0); };
    renderCommandCards($('#commands'), me.cards || [], call);
    for (const b of $('#commands').children) if (cardTarget(me.cards?.[+b.dataset.card]) === 'spot') $('.place-badge', b).textContent = 'Marks the center';
    $('#commands').hidden = false;
    window.onkeydown = (e) => { const i = +e.key - 1; if (e.key >= '0' && e.key <= '4' && i < (me.cards?.length || 0)) call(i); };
    tick = (dt) => {
      const events = match.update(dt, []);
      if (events.length) arena.onEvents(events);
      manual = Math.max(0, manual - dt);
      if (['fight', 'sudden'].includes(match.phase)) pilots.forEach((p, side) => {
        if (side === 0 && manual) return;
        const d = p.tick(dt, { src: match.world, vessels, side, ring: match.world.ring });
        if (d) match.setCommand(side, d.card, d.x, d.y);
      });
      for (const b of $('#commands').children) b.classList.toggle('on', +b.dataset.card === match.world.fighters[0].cmd);
      paintHud(Math.max(0, match.phase === 'intro' ? FIGHT.limit : match.timeLeft));
      arena.frame(dt);
      if (match.result && (after -= dt) <= 0) {
        after = Infinity;
        const won = match.result.winner === 0, draw = match.result.winner < 0;
        $('#commands').hidden = true;
        window.onkeydown = null;
        show(el('h1', { text: draw ? 'A draw' : won ? `You beat ${foe.name}` : `${foe.name} wins` }),
          el('p', { text: `${won ? 'Now raise a bot of your own and send one back.' : 'Raise a bot of your own, teach it to win, and send one back.'} Training is free and runs in this browser.` }),
          el('a', { class: 'btn btn-primary btn-big', href: '/', text: 'Raise your own bot' }),
          el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn btn-quiet', text: 'Fight again', onclick: fight }), el('button', { type: 'button', class: 'btn btn-quiet', text: 'Change fighter', onclick: intro })));
      }
    };
  }
  intro();
}

async function load(url, gone) {
  const res = await fetch(url);
  if (res.ok) return res.json();
  throw Object.assign(new Error(url), { gone: res.status === 404 && gone });
}

try {
  if (query.has('watch')) watch(await load(`/api/replay/${encodeURIComponent(query.get('watch'))}`, 'This replay is gone. Replays last 7 days.'));
  else if (query.has('duel')) {
    const index = await load('rivals/index.json');
    const [bot, house] = await Promise.all([load(`/api/duel/${encodeURIComponent(query.get('duel'))}`, 'This link does not lead to a bot any more.'), Promise.all(index.map((r) => load(`rivals/${r.file}`)))]);
    duel(bot, house);
  } else location.replace('/');
} catch (err) {
  if (!err.gone) console.error(err);
  show(el('h1', { text: err.gone ? 'Nothing here' : 'Something went wrong' }), el('p', { text: err.gone || 'Reload the page to try again.' }), embedded ? null : el('a', { class: 'btn btn-primary', href: '/', text: 'Play Skirry' }));
}
requestAnimationFrame(loop);
