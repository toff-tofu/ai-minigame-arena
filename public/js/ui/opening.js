// The opening a new player sees before anything else: a half-trained vessel
// loses a fight, the player praises it for one thing, it practices for real in
// this browser, and it wins the rematch. Only then is there talk of signing in.
// Nothing here needs the server once the page and its workers have loaded.

import { Arena } from '../render/arena.js';
import { portrait } from '../render/art.js';
import { initAudio, setSound } from '../audio.js';
import { keepVessel } from '../newcomer.js';
import { newcomerArrived, notNew, step, visited } from '../counts.js';
import { Trainer } from '../train/trainer.js';
import { decodeHalf, decodeParams } from '../sim/brain.js';
import { FIGHT } from '../sim/constants.js';
import { evaluateTasks } from '../sim/es.js';
import { BOUTS_A_ROUND, FirstLesson, firstMatch } from '../sim/first-lesson.js';
import { makeRng } from '../sim/rng.js';
import { buildHud } from './duel-hud.js';
import { $, el } from './widgets.js';

const WORKERS = 4;
const MIN_ROUNDS = 6; // every round after the first win makes it surer
const MAX_ROUNDS = 24;
const PATIENCE_MS = 12_000; // on a slow device, two wins in a row are enough after this
const ROUND_MS = 1300; // long enough to watch it change
const WORKER_MS = 20_000; // a worker silent for this long never loaded
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}

export async function playOpening({ canSignIn }) {
  newcomerArrived();
  visited();
  const [raised, bramble] = await Promise.all([loadJson('newcomer.json'), loadJson('rivals/bramble.json')]);
  const me = { ...raised, cards: [], params: decodeHalf(raised.params) };
  const foe = { ...bramble, cards: [], params: decodeParams(bramble.params) };

  // Workers load their code now, so practice needs nothing more from the server.
  const trainer = new Trainer(null);
  let pool = [];
  try {
    pool = trainer.makeWorkers(WORKERS);
    for (const worker of pool) worker.onerror = () => {
      pool = [];
      for (const job of trainer.jobs.values()) job.reject(new Error('Workers are unavailable'));
      trainer.jobs.clear();
    };
  } catch { pool = []; }

  const canvas = el('canvas', { 'aria-label': 'The fighting ring' });
  const card = el('section', { class: 'play-card frame', 'aria-live': 'polite' });
  const note = el('p', { class: 'opening-note', role: 'status', hidden: true });
  const lessonPanel = el('section', { class: 'opening-lesson frame', 'aria-label': 'Practice', hidden: true });
  const skip = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Skip intro' });
  const sound = $('#sound-toggle').cloneNode(true);
  sound.removeAttribute('id');
  const match = el('div', { class: 'match', hidden: true },
    el('div', { class: 'hud' },
      el('div', { class: 'hud-side hud-me' }),
      el('div', { class: 'hud-clock' }, el('div', { class: 'clock' })),
      el('div', { class: 'hud-side hud-foe' })));
  const stage = el('main', { class: 'opening play-stage' }, canvas, match, note, lessonPanel, card, el('div', { class: 'opening-corner' }, sound, skip));
  document.body.append(stage);
  document.body.classList.add('in-opening');

  const arena = new Arena(canvas, { labels: false, aimLines: false, mine: 0, maxZoom: 1.6 });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) arena.opts.shake = 0.25;
  arena.setArena('grove');

  let soundOn = true, over = false, tick = null, frame = 0, previous = performance.now(), leave;
  const left = new Promise((resolve) => { leave = resolve; });
  const resize = () => arena.resize();
  const wake = () => initAudio();
  window.addEventListener('resize', resize);
  window.addEventListener('pointerdown', wake, { once: true });
  window.addEventListener('keydown', wake, { once: true });
  setSound(soundOn);
  sound.addEventListener('click', () => {
    soundOn = !soundOn;
    setSound(soundOn);
    sound.setAttribute('aria-pressed', String(soundOn));
    sound.title = soundOn ? 'Sound on' : 'Sound off';
  });
  skip.addEventListener('click', () => { step('skip'); leave(); });

  function loop(now) {
    const dt = Math.min(0.1, (now - previous) / 1000);
    previous = now;
    try { tick?.(dt); arena.frame(dt); } catch (err) { console.error(err); leave(); }
    if (!over) frame = requestAnimationFrame(loop);
  }

  function show(...nodes) {
    card.replaceChildren(...nodes.filter(Boolean));
    card.hidden = !nodes.length;
    $('.btn-primary', card)?.focus({ preventScroll: true });
  }
  function say(text) {
    if (note.textContent === text && !note.hidden) return;
    note.textContent = text;
    note.hidden = !text;
  }
  const picture = (v) => portrait(v.look, v.loadout, 120, 120, { scale: 1.5, feet: 2 });
  const button = (text, onclick, kind = 'btn-primary btn-big') => el('button', { type: 'button', class: `btn ${kind}`, text, onclick });

  function put(fight) {
    arena.setWorld(fight.world);
    arena.resize();
    arena.reset(true);
  }

  // Shows a whole fight. comment(fight) may return a line to put under it.
  function watch(comment) {
    show();
    const fight = firstMatch(me, foe);
    put(fight);
    const paint = buildHud(match, [me, foe]);
    match.hidden = false;
    let after = 2;
    return new Promise((resolve) => {
      tick = (dt) => {
        const events = fight.update(dt, []);
        if (events.length) arena.onEvents(events);
        paint(fight.world.fighters, fight.phase === 'intro' ? FIGHT.limit : fight.timeLeft);
        say(comment(fight) || '');
        if (fight.result && (after -= dt) <= 0) {
          tick = null;
          say('');
          match.hidden = true;
          resolve(fight.result);
        }
      };
    });
  }

  // Practice in view: one endless bout, fought by the mind while it changes.
  function spar() {
    let fight;
    const start = () => {
      fight = firstMatch(me, foe);
      while (fight.phase === 'intro') fight.tick([]);
      put(fight);
    };
    start();
    tick = (dt) => {
      const events = fight.update(dt, []);
      if (events.length) arena.onEvents(events);
      if (fight.result) start();
    };
  }

  async function evaluate(shared, tasks) {
    const worker = pool[evaluate.next++ % pool.length];
    if (worker) {
      const stuck = pause(WORKER_MS).then(() => { throw new Error('A worker took too long'); });
      try { return await Promise.race([trainer.run(worker, shared, tasks), stuck]); }
      catch (err) { console.warn('Practicing without workers.', err); pool = []; }
    }
    const results = [];
    for (const task of tasks) {
      results.push(...evaluateTasks(shared, [task]));
      await pause(0);
    }
    return results;
  }
  evaluate.next = 0;

  const lesson = new FirstLesson(me, foe, makeRng((Math.random() * 2 ** 31) | 0));
  const tests = [];

  async function practice() {
    show();
    spar();
    const title = el('h2', { text: `${me.name} is practicing` });
    const line = el('p', { text: `It tries small changes, and your praise decides which ones it keeps.` });
    const chart = el('div', { class: 'opening-bars', role: 'img' });
    const count = el('p', { class: 'fine' });
    lessonPanel.replaceChildren(title, line, chart, count);
    lessonPanel.hidden = false;
    const paint = () => {
      const most = Math.max(20, ...tests.map((t) => t.hits));
      chart.replaceChildren(...tests.slice(-MIN_ROUNDS * 2).map((t) => el('span', { class: t.won ? 'won' : '' }, el('i', { style: `height:${Math.max(4, t.hits / most * 100)}%` }), el('b', { text: t.hits }))));
      chart.setAttribute('aria-label', `Dagger hits in each test fight: ${tests.map((t) => t.hits).join(', ')}`);
      count.textContent = `Dagger hits in each test fight · ${lesson.rounds * BOUTS_A_ROUND} practice bouts so far`;
    };
    paint();
    const until = lesson.rounds + MAX_ROUNDS;
    const enough = lesson.rounds + MIN_ROUNDS, begun = performance.now();
    while (!over && lesson.rounds < until) {
      const started = performance.now();
      await lesson.round(evaluate, Math.max(1, pool.length));
      const test = await lesson.test(() => pause(0));
      if (over) return;
      await pause(ROUND_MS - (performance.now() - started));
      if (!tests.some((t) => t.hits) && test.hits) line.textContent = `There it goes! ${me.name} found out what its dagger is for.`;
      else if (test.won && !tests.some((t) => t.won)) line.textContent = `${me.name} just beat Bramble in a test fight. A little more practice to make sure.`;
      tests.push(test);
      paint();
      if ((lesson.rounds >= enough || performance.now() - begun > PATIENCE_MS) && tests.length > 1 && tests.slice(-2).every((t) => t.won)) break;
    }
    await pause(600);
    lessonPanel.hidden = true;
    tick = null;
  }

  // Shows a card and waits for its main button.
  const ask = (text, ...nodes) => new Promise((resolve) => { show(...nodes, button(text, resolve)); });

  async function story() {
    put(firstMatch(me, foe));
    await ask('Watch it fight', picture(me),
      el('h1', { text: `Meet ${me.name}` }),
      el('p', { text: `${me.name} is yours, and only half trained. Vessels fight on their own. You teach the mind, and it does the rest. First up is Bramble, who swings a hammer.` }),
      canSignIn ? el('p', { class: 'fine' }, 'Played before? ', el('a', { href: '/auth/google', text: 'Sign in', onclick: notNew })) : null);
    await watch((fight) => fight.phase === 'intro' ? 'You are on the left, in gold.'
      : fight.result ? 'Bramble wins.'
        : fight.fightTime > 2.5 ? `${me.name} gets in close, but it never uses its dagger.` : `${me.name} fights on its own.`);
    if (over) return;
    step('watch');
    await ask('Praise dagger hits', picture(me),
      el('h1', { text: `${me.name} lost` }),
      el('p', { text: `It knows how to move and how to dash, but nobody has taught it to use its dagger. Vessels learn from praise. Praise every dagger hit, and ${me.name} will work out the rest by practicing.` }));
    step('praise');
    await practice();
    for (;;) {
      if (over) return;
      const ready = tests.at(-1)?.won;
      await ask('Fight Bramble again', picture(me),
        el('h1', { text: ready ? `${me.name} is ready` : 'Time for a rematch' }),
        el('p', { text: `That was ${lesson.rounds * BOUTS_A_ROUND} practice bouts. In its last test fight, ${me.name} landed ${tests.at(-1).hits} dagger hits. The first time, it landed none.` }));
      const result = await watch((fight) => fight.result ? (fight.result.winner === 0 ? `${me.name} wins!` : 'Bramble wins again.')
        : fight.phase !== 'intro' && fight.stats[0].hits >= 5 ? 'It learned that from you.' : '');
      if (over) return;
      if (result.winner === 0) break;
      await ask('Practice some more', picture(me), el('h1', { text: 'Not yet' }), el('p', { text: `${me.name} needs a little more practice.` }));
      await practice();
    }
    step('win');
    await keep();
  }

  async function keep() {
    skip.hidden = true;
    const kept = await keepVessel({ vessel: me, params: me.params, rounds: lesson.rounds, bouts: lesson.rounds * BOUTS_A_ROUND, sound: soundOn })
      .catch((err) => { console.error(err); return null; });
    const name = el('input', { maxlength: 18, value: me.name, autocomplete: 'off', spellcheck: 'false' });
    const rename = async () => {
      const next = name.value.trim();
      if (next && next !== me.name) { me.name = next; await kept?.rename(next); }
    };
    await new Promise((resolve) => {
      const go = async () => { await rename().catch(console.error); resolve(); };
      const signIn = async () => { await rename().catch(console.error); location.href = '/auth/google'; };
      show(picture(me),
        el('h1', { text: 'You taught it that' }),
        el('p', { text: 'Your vessel is yours to keep. Change how it looks, give it new gear, and teach it more.' }),
        el('label', { class: 'field' }, el('span', { text: 'Its name' }), name),
        canSignIn ? el('p', { text: 'Sign in to fight other players and keep it on every device.' }) : null,
        canSignIn ? button('Sign in with Google', signIn) : null,
        button(canSignIn ? 'Keep playing as a guest' : 'Keep playing', go, canSignIn ? 'btn-quiet' : undefined));
    });
    leave();
  }

  frame = requestAnimationFrame(loop);
  try {
    await Promise.race([left, story()]);
  } finally {
    over = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointerdown', wake);
    window.removeEventListener('keydown', wake);
    for (const worker of pool) worker.terminate();
    stage.remove();
    document.body.classList.remove('in-opening');
  }
}
