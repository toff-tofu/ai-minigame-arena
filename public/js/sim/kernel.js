// The network's sums, eight outputs at a time in WebAssembly. Training spends
// most of its time here. Each output still adds up the same numbers in the
// same order and in the same precision as the plain loop in brain.js, so a
// mind acts exactly the same with either one.
//
// The weights are copied into WebAssembly memory in an order that suits the
// loop. That only pays off when a mind thinks many times without changing, so
// it is on just inside fastMath(), which training rounds and test fights use.
// Where WebAssembly is missing, the plain loop takes over.

// Built from this loop, for each block of eight outputs:
//   s[0..7] = w[0..7]                          (biases)
//   for each input i: s[0..7] += w[8 + 8i ..] * x[i]
// with f32 weights and inputs widened to f64 (f64x2.promote_low_f32x4).
const CODE = 'AGFzbQEAAAABCQFgBX9/f39/AAMCAQAFBgEBgAKAAgcSAgZtZW1vcnkCAAVkZW5zZQAACuwBAekBAgJ/BXsgASADQQJ0aiEFA0AgAP1dAwD9XyEIIAD9XQMI/V8hCSAA/V0DEP1fIQogAP1dAxj9XyELIABBIGohACABIQYDQCAG/QkCAP1fIQcgCCAHIAD9XQMA/V/98gH98AEhCCAJIAcgAP1dAwj9X/3yAf3wASEJIAogByAA/V0DEP1f/fIB/fABIQogCyAHIAD9XQMY/V/98gH98AEhCyAAQSBqIQAgBkEEaiEGIAYgBUkNAAsgAiAI/QsEACACIAn9CwQQIAIgCv0LBCAgAiAL/QsEMCACQcAAaiECIARBAWsiBA0ACws=';

const LANES = 8;
const SUMS_AT = 8192, WEIGHTS_AT = 16384; // bytes; inputs start at 0
let engine; // undefined until first used, null where WebAssembly is missing
let packed = null; // inside fastMath(): each mind's weights copied so far
let top = 0; // next free weight slot, counted in floats

function load() {
  try {
    const bytes = Uint8Array.from(atob(CODE), (c) => c.charCodeAt(0));
    const { memory, dense } = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
    return { dense, floats: new Float32Array(memory.buffer), sums: new Float64Array(memory.buffer, SUMS_AT, (WEIGHTS_AT - SUMS_AT) / 8) };
  } catch {
    return null;
  }
}

/** Runs `fn` with fast sums. No mind's weights may change until it returns. */
export function fastMath(fn) {
  if (engine === undefined) engine = load();
  if (!engine || packed) return fn();
  packed = new Map();
  top = WEIGHTS_AT / 4;
  try { return fn(); } finally { packed = null; }
}

/** Where a mind's copied weights are kept, or null outside fastMath(). */
export function weightsFor(params) {
  if (!packed) return null;
  let blocks = packed.get(params);
  if (!blocks) packed.set(params, blocks = []);
  return blocks;
}

// Copies one block. `also` is a second set of weights into the same outputs,
// laid out by input instead of by output (the reflex grid).
function pack(p, B, also, nAlso) {
  const nBlocks = Math.ceil(B.nOut / LANES), n = B.nIn + nAlso;
  const size = nBlocks * LANES * (n + 1);
  const { floats } = engine;
  if (top + size > floats.length) return { at: -1 };
  const at = top;
  top += size;
  for (let b = 0; b < nBlocks; b++) {
    const to = at + b * LANES * (n + 1);
    for (let l = 0; l < LANES; l++) {
      const j = b * LANES + l, on = j < B.nOut;
      floats[to + l] = on ? p[B.b + j] : 0;
      const row = B.w + j * B.nIn;
      for (let i = 0, k = to + LANES + l; i < B.nIn; i++, k += LANES) floats[k] = on ? p[row + i] : 0;
      for (let i = 0, k = to + (B.nIn + 1) * LANES + l; i < nAlso; i++, k += LANES) floats[k] = on ? p[also + i * B.nOut + j] : 0;
    }
  }
  return { at: at * 4, n, nBlocks };
}

/** One block's sums, or null if there was no room for its weights. */
export function fastSums(blocks, p, B, x, xOff = 0, also = 0, y = null) {
  const k = blocks[B.k] ||= pack(p, B, also, y ? y.length : 0);
  if (k.at < 0) return null;
  const { floats, sums } = engine, nIn = B.nIn;
  for (let i = 0; i < nIn; i++) floats[i] = x[xOff + i];
  if (y) for (let i = 0; i < y.length; i++) floats[nIn + i] = y[i];
  engine.dense(k.at, 0, SUMS_AT, k.n, k.nBlocks);
  return sums;
}
