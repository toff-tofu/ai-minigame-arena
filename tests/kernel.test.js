import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHS, HEADS, N_IN, TOKENS, TOKEN_DIM, createMind, makeBrain } from '../public/js/sim/brain.js';
import { fastMath, weightsFor } from '../public/js/sim/kernel.js';
import { makeRng } from '../public/js/sim/rng.js';

test('fast training math acts exactly like the plain loop, for every shape and size', () => {
  const rng = makeRng(12);
  const tokens = Float32Array.from({ length: TOKENS * TOKEN_DIM }, () => rng.gauss());
  tokens.count = 5;
  for (const A of ARCHS) {
    const params = createMind(rng, A.shape, A.size);
    const inputs = Array.from({ length: 10 }, () => Float32Array.from({ length: N_IN }, () => rng.gauss()));
    // Ten thoughts in a row, so memory carries over in the shapes that have it.
    const think = () => {
      const brain = makeBrain(params);
      return inputs.map((x, i) => [...brain.forward(x, i % HEADS, tokens), ...brain.feat]);
    };
    const plain = think();
    fastMath(() => {
      assert.ok(weightsFor(params), 'the fast math is on');
      assert.deepEqual(think(), plain, A.id);
      assert.ok(weightsFor(params).some((b) => b?.at > 0), 'and was used');
    });
    assert.equal(weightsFor(params), null);
  }
});

test('fast math sees new weights each time, and runs out of room safely', () => {
  const rng = makeRng(3), params = createMind(rng), x = new Float32Array(N_IN).fill(0.4);
  const out = () => [...makeBrain(params).forward(x)];
  fastMath(out);
  params[5] += 1;
  assert.deepEqual(fastMath(out), out());
  const minds = Array.from({ length: 200 }, () => createMind(rng, 'sprawl', 'huge'));
  const all = () => minds.map((p) => [...makeBrain(p).forward(x)]);
  assert.deepEqual(fastMath(all), all());
});
