import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultUsername } from '../server/usernames.js';
import { COLOR_NAMES } from '../public/js/ui/names.js';
import { LOOK } from '../public/js/sim/constants.js';

test('Accounts without a username get a readable one that stays the same', () => {
  const names = Array.from({ length: 3000 }, (_, i) => defaultUsername(`google-${i}`));
  for (const name of names) {
    assert.match(name, /^[A-Z][a-z]+ [A-Z][a-z]+ \d{3}$/);
    assert.ok(name.length <= 18, name);
  }
  assert.ok(new Set(names).size > 2950);
  assert.equal(defaultUsername('google-7'), names[7]);
});

test('Every fur color and cloak dye has a name of its own', () => {
  const colors = [...LOOK.wool, ...LOOK.cloak];
  for (const color of colors) assert.ok(COLOR_NAMES[color], color);
  assert.equal(new Set(colors.map((color) => COLOR_NAMES[color])).size, colors.length);
});
