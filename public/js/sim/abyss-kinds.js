// Damage kinds and moving-thing kinds the abyss kit adds. Kept apart from
// abyss.js (no imports) so arcana.js can build its sets at load time.

// Damage kinds this file adds. Weapon kinds count as weapon hits for praise
// and stats; tick kinds are small and steady (no hitstop).
export const ABYSS_WEAPON_KINDS = ['saw', 'hook', 'kick', 'ember', 'emberFlare', 'star', 'shard', 'drum', 'rod', 'rodZap', 'rodStrike', 'sting', 'toxin',
  'sunCut', 'door', 'crush', 'leap', 'hex', 'bonearrow', 'twin', 'eclipse', 'anchorDrag', 'heave', 'riposte', 'thornshot', 'boulder', 'ray', 'frog', 'zap', 'tar', 'ant'];
export const ABYSS_TICK_KINDS = ['saw', 'ember', 'sunray', 'swarm', 'sanct', 'tie', 'thicket'];
export const ABYSS_SPELL_KINDS = ['sunray', 'uplift', 'topple', 'comet', 'swarm', 'snare', 'iceburst', 'shade', 'gaze', 'shardspit', 'loopcut',
  'constellation', 'thicket', 'oath', 'rift', 'fallstar', 'twister', 'tie'];
// Moving things with a heading and a speed (a.spd): gales turn them, magnets
// bend them, black holes swallow them.
export const ABYSS_SHOTS = new Set(['hook', 'starshard', 'trident', 'bonearrow', 'thorn', 'boulder', 'ant', 'gaze', 'voidshard', 'comet']);
// Lobbed things: the thrower's position rides in the x2/y2 network slots.
export const ABYSS_LOBS = new Set(['starlob', 'frog', 'tar', 'antlob', 'leap']);
