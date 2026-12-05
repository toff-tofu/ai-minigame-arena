import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.DOMMatrix ??= class DOMMatrix {};
const { bindAutoCards } = await import('../public/js/ui/auto-cards.js');
const { FightScreen } = await import('../public/js/ui/fight.js');
const { DelveScreen } = await import('../public/js/ui/delve.js');

class Toggle extends EventTarget {
  checked = false;
  attributes = {};
  parts = { b: {}, small: {}, '.autoplay-label': {} };

  setAttribute(name, value) { this.attributes[name] = value; }
  querySelector(selector) { return this.parts[selector]; }
}

test('the Fight gate, ring, and Delve update the same Auto Cards setting', (t) => {
  const gate = new Toggle(), ring = new Toggle(), dungeon = new Toggle();
  const elements = { '#opt-autoplay': gate, '#autoplay-toggle': ring, '#dv-auto': dungeon };
  globalThis.document = { querySelector: (selector) => elements[selector] };
  t.after(() => { delete globalThis.document; });

  const saved = [];
  const app = { state: { settings: { autoPlay: false } }, save: () => saved.push(app.state.settings.autoPlay) };
  const vessel = { cards: [{ name: 'Guard' }] };
  const bot = { cmd: -1 };
  const fighter = { cmd: -1, hp: 20, maxHp: 100 };
  const fight = Object.assign(Object.create(FightScreen.prototype), {
    app, mode: 'local', matchMode: 'self', side: 0, vessels: [vessel, vessel],
    match: {
      phase: 'fight', world: { fighters: [{}, bot] },
      setCommand(side, card) { this.world.fighters[side].cmd = card; },
    },
    pilot: { tick: () => ({ card: 0 }) },
  });
  const delve = Object.assign(Object.create(DelveScreen.prototype), {
    app, mode: 'local', side: 0, vessels: [vessel], pilotT: 1,
    run: { phase: 'fight', world: { fighters: [fighter] } },
    command: (card) => { fighter.cmd = card; },
  });
  bindAutoCards(app, fight, delve);

  const assertToggleState = (on) => {
    assert.equal(app.state.settings.autoPlay, on);
    assert.equal(gate.checked, on);
    for (const button of [ring, dungeon]) {
      assert.equal(button.attributes['aria-pressed'], String(on));
      assert.equal(button.parts.b.textContent, on ? 'on' : 'off');
    }
  };
  const advance = () => { fight.autoplayTick(2); delve.autoTick(2); };

  assertToggleState(false);
  advance();
  assert.equal(bot.cmd, -1);
  assert.equal(fighter.cmd, -1);

  gate.checked = true;
  gate.dispatchEvent(new Event('change'));
  assertToggleState(true);
  advance();
  assert.equal(bot.cmd, 0);
  assert.equal(fighter.cmd, 0);

  dungeon.dispatchEvent(new Event('click'));
  assertToggleState(false);
  assert.equal(bot.cmd, -1, 'the practice bot returns to Usual even when switched off from Delve');
  fighter.cmd = -1;
  advance();
  assert.equal(bot.cmd, -1);
  assert.equal(fighter.cmd, -1);

  ring.dispatchEvent(new Event('click'));
  assertToggleState(true);
  assert.deepEqual(saved, [true, false, true]);

  delve.manualUntil = performance.now() + 8000;
  delve.paintAuto();
  assert.equal(dungeon.parts.small.textContent, 'Paused while you play');
  delve.autoTick(0, delve.manualUntil);
  assert.equal(dungeon.parts.small.textContent, 'It calls the cards');
});
