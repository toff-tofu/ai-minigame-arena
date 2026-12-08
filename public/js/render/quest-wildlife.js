// Quest wildlife uses the same ink and cel shading as the existing bestiary.
// The bodies read at game zoom. Local shells, tools and plumage change their outlines.
import { TAU, blob, cel, chain, dark, dots, ell, flat, flame, glow, glowEye, limb, lines, mix, poly, rim, rune } from './inkkit.js';

const { cos, sin } = Math;
const diamond = (x, y, w, h) => poly([[x, y - h], [x + w, y], [x, y + h], [x - w, y]]);
const idle = (p, n) => sin(p.t * n);
const stride = (p, n) => sin((p.moving ? p.walk : p.t) + n) * (p.moving ? 6 : 1);

const materials = {
  lantern: '#cd8a44', chain: '#8c9ca4', fin: '#6fadb0', bell: '#b59158', rivet: '#a06953',
  reed: '#969754', fan: '#bf8d7a', gills: '#ca8278', antler: '#caa98d', caps: '#c8876b',
  tassel: '#c3a665', branch: '#7c523f', hook: '#ad8367', crest: '#b38c7f', scoop: '#a79a9c',
  shard: '#9cbdc6', lens: '#8ac6be', crown: '#99838b', mask: '#bb9c7c', band: '#ae8259',
  saw: '#af8e83', vent: '#cb7050', comb: '#cda957', stack: '#9a7769', fern: '#86a761',
  rune: '#8fada6', lichen: '#a7ae72', wool: '#d3ba99', shell: '#e4c3af', fruit: '#cb8659',
};

const details = {
  lantern(ctx, p, s, c, l) {
    chain(ctx, -3, -16, -3, -3, 3, s, c);
    cel(ctx, poly([[-10,-6],[-12,6],[-7,10],[4,10],[8,5],[6,-6]]), c, s);
    flat(ctx, ell(-2, 2, 5.1, 6), dark(c), s);
    flame(ctx, -2, 6, 0.54, l, p.t, s);
    lines(ctx, [[-5,-5,-6,8],[1,-5,3,8]], dark(c), 1.1, s);
  },
  chain(ctx, p, s, c) {
    chain(ctx, -14, -8, 4, 8 + idle(p, 8) * 3, 5, s, c);
    cel(ctx, ell(7, 8, 6, 3.8, -0.6), c, s);
  },
  fin(ctx, p, s, c, l) {
    const swing = idle(p, 9) * 3;
    cel(ctx, blob([[-17,3],[-18,-15+swing],[-8,-10],[-3,-20+swing],[4,-13],[9,3]]), c, s);
    lines(ctx, [[-11,1,-13,-10+swing],[-5,2,-4,-13+swing],[2,2,3,-8]], l, 1, s);
  },
  gills(ctx, p, s, c, l) {
    for (let i = 0; i < 3; i++) {
      const x = -10 + i * 7;
      cel(ctx, blob([[x-4,4],[x-7,-6],[x-4,-11+i],[x+3,-5],[x+4,6]]), c, s);
      lines(ctx, [[x+1,4,x-3,-6]], l, 1.15, s);
    }
  },
  bell(ctx, p, s, c, l) {
    ctx.rotate(idle(p, 5) * 0.18 + p.act * 0.2);
    cel(ctx, blob([[-13,7],[-9,0],[-9,-8],[-2,-15],[5,-10],[8,0],[13,7],[6,11],[-6,11]]), c, s);
    flat(ctx, ell(0, 8, 12, 3.1), dark(c), s);
    flat(ctx, ell(0, 11, 2.6, 3), l, s);
  },
  rivet(ctx, p, s, c, l) {
    cel(ctx, poly([[-16,4],[-15,-8],[9,-12],[16,-5],[13,5],[-3,8]]), c, s);
    dots(ctx, [[-12,-5,1.8],[-7,4,1.8],[9,-7,2],[10,2,1.6]], l, s);
    lines(ctx, [[-11,1,-2,-4,7,-3]], dark(c), 1.15, s);
  },
  reed(ctx, p, s, c, l) {
    const sway = idle(p, 4) * 3;
    lines(ctx, [[-9,9,-9,-6,-16+sway,-24],[-2,11,1,1,2+sway,-26],[3,10,6,0,16+sway,-18]], c, 2.5, s);
    for (const [x,y] of [[-16,-24],[2,-26],[16,-18]]) cel(ctx, ell(x+sway, y, 2.5, 5, -0.25), l, s);
  },
  fan(ctx, p, s, c, l) {
    const open = 5 + p.k * 7;
    for (let i = -2; i <= 2; i++) {
      const x = i * open;
      cel(ctx, limb([[0,8],[x*0.5,-3],[x,-18+Math.abs(i)*2]], 4, 1.4), c, s);
      dots(ctx, [[x,-17+Math.abs(i)*2,1.7]], l, s);
    }
  },
  antler(ctx, p, s, c, l) {
    cel(ctx, limb([[-4,6],[-6,-7],[-16,-19],[-12,-29]], 7, 1.7), c, s);
    cel(ctx, limb([[-7,-7],[0,-15],[3,-22]], 5, 1.4), c, s);
    cel(ctx, limb([[-8,-15],[-17,-18],[-20,-25]], 4.5, 1.2), l, s);
    cel(ctx, limb([[1,5],[10,-8],[14,-21]], 5, 1.7), c, s);
  },
  caps(ctx, p, s, c, l) {
    for (const [x,y,r] of [[-13,-9,6],[0,-16,10],[10,-7,5]]) {
      cel(ctx, limb([[x,8],[x-2,y+4],[x,y]], 5, 3), l, s);
      cel(ctx, blob([[x-r,y+2],[x-r*.65,y-r*.65],[x+r*.5,y-r*.8],[x+r,y+1]]), c, s);
      dots(ctx, [[x-2,y-2,1.4],[x+3,y-3,1.2]], l, s);
    }
  },
  tassel(ctx, p, s, c, l) {
    for (let i = -2; i <= 2; i++) {
      const lean = idle(p, 10) * (i+2);
      cel(ctx, limb([[i*4,0],[i*5+lean,7],[i*5+lean*2,15-Math.abs(i)]], 4.3, 0.6), i % 2 ? c : l, s);
    }
  },
  branch(ctx, p, s, c, l) {
    cel(ctx, limb([[-16,6],[-5,-2],[1,-13],[14,-20]], 9, 1.7), c, s);
    cel(ctx, limb([[1,-12],[-3,-22],[-10,-26]], 6, 1.2), c, s);
    cel(ctx, limb([[6,-16],[17,-14],[22,-18]], 5, 1.2), c, s);
    lines(ctx, [[-14,4,-6,1,1,-10]], l, 1, s);
  },
  hook(ctx, p, s, c, l) {
    const reach = p.act * 5;
    cel(ctx, limb([[-10,-11],[-3,-5],[9+reach,-4],[12+reach,4]], 7, 5), c, s);
    cel(ctx, limb([[12+reach,4],[7+reach,10],[2+reach,6],[4+reach,2]], 5.4, 1.8), l, s);
  },
  crest(ctx, p, s, c, l) {
    cel(ctx, poly([[-10,6],[-19,-12],[-10,-9],[-9,-22],[-2,-11],[8,-19],[5,-7],[13,-7],[9,5]]), c, s);
    lines(ctx, [[-8,3,-11,-8],[-2,4,-3,-9],[5,3,8,-7]], l, 1.1, s);
  },
  scoop(ctx, p, s, c, l) {
    cel(ctx, poly([[-9,7],[-8,-12],[10,-10],[14,1],[9,10],[-3,12]]), c, s);
    flat(ctx, poly([[-5,-9],[9,-7],[11,1],[6,6],[-4,5]]), dark(c), s);
    lines(ctx, [[-5,7,8,6,11,2]], l, 1.6, s);
  },
  shard(ctx, p, s, c, l) {
    for (const [x,y,w,h] of [[-12,-5,6,10],[-2,-12,8,19],[9,-6,6,13]]) {
      cel(ctx, diamond(x,y,w,h), c, s);
      flat(ctx, poly([[x,y-h],[x+w,y],[x,y+2]]), l, s, 0.45);
    }
  },
  lens(ctx, p, s, c, l) {
    cel(ctx, ell(0, -4, 12, 11, -0.3), c, s);
    flat(ctx, ell(1, -4, 8, 8), dark(c, 0.62), s);
    flat(ctx, ell(2, -5, 5.5, 6.5, 0.36), mix(c, l, 0.55), s);
    glowEye(ctx, 3, -6, 2.2 + p.k, l, s);
    lines(ctx, [[-3,-8,0,-11,4,-10]], l, 1.1, s);
  },
  crown(ctx, p, s, c, l) {
    cel(ctx, poly([[-13,5],[-17,-10],[-8,-5],[-5,-16],[1,-7],[9,-19],[11,-6],[17,-12],[13,6]]), c, s);
    flat(ctx, diamond(0,-2,3,5), l, s);
  },
  mask(ctx, p, s, c, l) {
    cel(ctx, poly([[-13,-7],[-4,-13],[11,-7],[12,2],[6,9],[0,13],[-9,5]]), c, s);
    flat(ctx, poly([[-9,-5],[-3,-4],[-4,1],[-9,0],[0,2],[2,-4],[8,-6],[8,-1]]), dark(c), s);
    dots(ctx, [[-6,-3,1.3],[5,-3,1.3]], l, s);
  },
  band(ctx, p, s, c, l) {
    cel(ctx, poly([[-17,-3],[-8,-10],[12,-7],[16,-2],[11,4],[-9,6]]), c, s);
    lines(ctx, [[-13,0,-5,-5,12,-4]], l, 1.3, s);
    dots(ctx, [[-10,2,1.3],[3,-2,1.5],[10,0,1.3]], dark(c), s);
  },
  saw(ctx, p, s, c, l) {
    cel(ctx, poly([[-17,3],[-17,-5],[-12,-3],[-12,-12],[-6,-7],[-4,-14],[2,-8],[5,-15],[9,-8],[12,-12],[17,-4],[12,6]]), c, s);
    lines(ctx, [[-13,0,-5,-3,13,-3]], l, 1.3, s);
  },
  vent(ctx, p, s, c, l) {
    for (let i = 0; i < 3; i++) {
      const x = -8 + i * 8;
      cel(ctx, limb([[x,5],[x-2,-4],[x-6,-13+i*2]], 7, 4.8), c, s);
      flat(ctx, ell(x-6,-13+i*2,3.5,2.4,-0.4), dark(c), s);
      if (p.k || p.act) glow(ctx, x-7, -16+i*2, 7, l, Math.max(p.k, p.act) * 0.5);
    }
  },
  comb(ctx, p, s, c, l) {
    for (const [x,y] of [[-9,-4],[0,-9],[9,-4],[0,1]]) {
      cel(ctx, poly(Array.from({length:6}, (_, i) => [x+cos(i*TAU/6)*6, y+sin(i*TAU/6)*6])), c, s);
      flat(ctx, ell(x,y,2.8,2.2), dark(c), s);
      dots(ctx, [[x+1,y-1,1]], l, s);
    }
  },
  stack(ctx, p, s, c, l) {
    for (const [x,y,r] of [[-8,-5,8],[0,-12,7],[5,-20,5]]) {
      cel(ctx, poly([[x-r,y+5],[x-r-1,y],[x-3,y-6],[x+r,y-4],[x+r+1,y+4]]), c, s);
      lines(ctx, [[x-r+2,y-1,x+2,y-4,x+r-1,y-2]], l, 1.2, s);
    }
  },
  fern(ctx, p, s, c, l) {
    cel(ctx, limb([[-14,6],[-8,-8],[4,-18],[13,-24]], 4, 1), c, s);
    for (let i=0; i<4; i++) {
      const x = -9+i*5, y = 2-i*6;
      cel(ctx, ell(x-4,y-4,6,2.4,0.55), c, s);
      flat(ctx, ell(x+4,y-1,6,2.4,-0.3), i%2 ? c : l, s);
    }
  },
  rune(ctx, p, s, c, l) {
    cel(ctx, poly([[-15,1],[-9,-10],[5,-14],[14,-8],[10,7],[-3,9]]), c, s);
    rune(ctx, -1, -2, 6, l, 2, s);
  },
  lichen(ctx, p, s, c, l) {
    for (const [x,y,r] of [[-12,-5,5],[-5,-7,6],[2,-10,7],[8,-9,5],[13,-4,4]]) {
      cel(ctx, ell(x,y,r,r*0.62,-0.6), c, s);
      dots(ctx, [[x-1.5,y,1.25],[x+2,y-1,1.3]], l, s);
    }
  },
  wool(ctx, p, s, c, l) {
    cel(ctx, blob([[-19,5],[-18,-7],[-12,-6],[-9,-13],[-4,-11],[2,-16],[9,-10],[14,-12],[17,-3],[13,6]]), c, s);
    lines(ctx, [[-12,2,-15,-5,-8,-5],[-4,4,-7,-4,0,-6],[6,1,4,-7,11,-7]], l, 1.4, s);
  },
  shell(ctx, p, s, c, l) {
    cel(ctx, blob([[-15,5],[-17,-8],[-8,-16],[1,-18],[12,-12],[17,-3],[7,5],[-4,10]]), c, s);
    lines(ctx, [[-4,6,-10,-4,-10,-11],[0,4,-1,-7,1,-14],[6,2,9,-5,11,-10]], l, 1.25, s);
  },
  fruit(ctx, p, s, c, l) {
    for (const [x,y] of [[-7,-4],[5,-8],[12,-1]]) {
      cel(ctx, ell(x,y,6.1,6.8), c, s);
      lines(ctx, [[x,y-5,x+2,y-11,x+5,y-11]], dark(c), 1.4, s);
      flat(ctx, ell(x-2,y-2,2,1.1,-0.5), l, s, 0.45);
    }
  },
};

function mark(ctx, p, s, art, x, y, size = 1, angle = 0) {
  const [base, trim, light] = art.colors;
  const material = mix(materials[art.detail], trim, 0.36);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(size,size);
  details[art.detail](ctx, p, s, mix(material, base, 0.16), light);
  ctx.restore();
}

function limpet(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  const shell = blob([[-24,-6],[-22,-20],[-13,-31],[1,-34],[15,-27],[23,-13],[18,-7]]);
  cel(ctx, blob([[-27,-1],[-25,-8],[-4,-12],[18,-11],[28,-7],[29,-2],[14,1]]), body, s);
  cel(ctx, shell, trim, s);
  rim(ctx, shell, s, light, 1.45, 0.63);
  mark(ctx,p,s,a,-6,-25,0.95,-0.12);
  glowEye(ctx, 22,-8,2.25,light,s);
  lines(ctx, [[20,-12,21,-20,25,-23],[25,-11,28,-15,32,-15]], trim, 1.9, s);
}

function siphon(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  const reach = p.k * -5 + p.act * 10;
  for (let i=0; i<4; i++) {
    const x = i*10-18, walk = stride(p,i*1.7);
    cel(ctx, limb([[x,-11],[x+walk,-6],[x-7+walk,0]], 7, 2.5), body, s);
  }
  cel(ctx, blob([[-23,-9],[-17,-25],[-2,-23],[8,-15],[19,-9],[12,-4],[-8,-3]]), body, s);
  cel(ctx, limb([[-7,-13],[5,-18],[9+reach,-27],[22+reach,-24]], 16, 11), trim, s);
  flat(ctx, ell(23+reach,-24,4.7+p.k*2,8.2,0.24), dark(body,0.55), s);
  mark(ctx,p,s,a,-13,-19,0.86,-0.3);
  glowEye(ctx, 14+reach,-16,1.8,light,s);
}

function skater(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  const flap = idle(p,10)*5;
  ctx.translate(0,-15+idle(p,5)*4);
  cel(ctx, limb([[-3,-7],[-20,-5],[-33,3],[-43,-3]], 8, 1.5), body, s);
  cel(ctx, poly([[-9,-8],[-27,-25-flap],[-34,-23-flap],[-22,-10],[2,-4]]), body, s);
  cel(ctx, blob([[-21,-7],[-14,-17],[2,-19],[19,-13],[23,-7],[5,-3]]), trim, s);
  cel(ctx, poly([[8,-11],[-4,0],[-26,4+flap],[-28,-2+flap],[-9,-15]]), body, s);
  mark(ctx,p,s,a,-14,-8+flap*.3,0.72,-0.5);
  glowEye(ctx, 16,-11,1.9,light,s);
}

function mimic(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  for (const x of [-17,13]) {
    cel(ctx, limb([[x,-8],[x*1.2,-5],[x*1.28+stride(p,x),0]], 8,3), body,s);
  }
  const split = p.k * 6 + p.act * 8;
  cel(ctx, poly([[-19,-15],[-22,-7],[-13,-1],[12,-2],[21,-9],[18,-17]]), body, s);
  for (const x of [-11,-3,5,12]) flat(ctx, poly([[x-2,-10],[x,-18],[x+2,-11]]), light,s,0.55);
  cel(ctx, poly([[-22,-12-split],[-21,-27-split],[-12,-33-split],[13,-32-split],[22,-24-split],[20,-13-split]]), trim,s);
  mark(ctx,p,s,a,-3,-27-split,0.9);
  glowEye(ctx,10,-20-split,2,light,s);
}

function burrower(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  const wiggle = idle(p,10)*4;
  cel(ctx, limb([[5,-13],[-13,-11],[-25,-7+wiggle],[-35,-4+wiggle]], 18,2), body,s);
  for (let i=0; i<4; i++) {
    const x = -20+i*8, y = -8-i*1.1+wiggle*(3-i)*0.14;
    cel(ctx, ell(x,y,7,6+i,-0.25), i%2 ? body : trim,s);
  }
  cel(ctx, blob([[2,-7],[3,-17],[13,-23],[23,-19],[32,-12],[23,-5],[16,-4]]), body,s);
  mark(ctx,p,s,a,12,-17,0.75,0.36);
  glowEye(ctx,21,-14,1.8,light,s);
}

function piper(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  for (let i=0; i<2; i++) {
    const x = i ? 5 : -9, walk = stride(p,i*2.9);
    cel(ctx, limb([[x,-26],[x+walk+5,-16],[x+walk,-2],[x+walk+7,0]], 5,2.3), i ? trim : dark(trim),s);
  }
  cel(ctx, blob([[-23,-25],[-19,-36],[-5,-41],[6,-33],[13,-23],[3,-17],[-15,-20]]),body,s);
  cel(ctx, limb([[7,-25],[19,-35],[13,-47],[21,-48]],12,6),trim,s);
  const forward = p.act*5;
  cel(ctx, poly([[17,-51],[27,-50],[39+forward,-43],[26,-44],[18,-45]]),body,s);
  mark(ctx,p,s,a,-13,-32,0.78,-0.19);
  glowEye(ctx,23,-48,1.8,light,s);
}

function spinner(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  for (let i=0; i<6; i++) {
    const x = -17+i*7, step = stride(p,i*1.9);
    cel(ctx, limb([[x,-12],[x*1.4,-10+step*0.5],[x*1.55+step,0]], 6,2), i<3 ? dark(trim) : body,s);
  }
  const center = ell(-2,-14,19,13,-0.12);
  cel(ctx,center,body,s);
  ctx.save();
  ctx.translate(-2,-14);
  ctx.rotate(p.act ? p.t*9 : idle(p,6)*.17);
  for (let i=0; i<5; i++) {
    ctx.rotate(TAU/5);
    cel(ctx, poly([[-4,-6],[-2,-17],[3,-19],[5,-7]]),trim,s);
  }
  ctx.restore();
  mark(ctx,p,s,a,-4,-15,0.71);
  glowEye(ctx,17,-11,1.8,light,s);
}

function leaper(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  ctx.translate(0,-p.hop*14);
  const back = -17 - p.k*4, kick = p.act*6;
  cel(ctx, limb([[3,-12],[back,-14],[back-4,-4],[back+10-kick,0]], 12,4),body,s);
  cel(ctx, blob([[-23,-12],[-19,-29],[-8,-27],[-4,-34],[12,-32],[24,-20],[19,-7],[-2,-4]]),trim,s);
  cel(ctx, limb([[11,-14],[19+kick,-9],[24+kick,-1]], 7,3),body,s);
  flat(ctx, ell(18,-24,7,5,-0.3),body,s);
  mark(ctx,p,s,a,-4,-27,0.79,-0.25);
  glowEye(ctx,21,-23,2,light,s);
}

function stalker(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  const crouch = p.k*5;
  for (const [i,x] of [[0,-17],[1,-11],[2,13],[3,17]]) {
    const walk = stride(p,i*1.9);
    cel(ctx, limb([[x,-15+crouch],[x+walk+4,-8],[x+walk,0]], 8,3), i%2 ? trim : dark(body),s);
  }
  cel(ctx, limb([[-17,-15],[-26,-10],[-34,-14-idle(p,5)*4],[-41,-12]], 10,1.4),body,s);
  cel(ctx, blob([[-26,-14],[-23,-26+crouch],[-10,-29+crouch],[3,-24+crouch],[11,-26],[22,-25],[29,-17],[24,-11],[5,-8],[-13,-9]]),body,s);
  mark(ctx,p,s,a,-13,-23+crouch,0.76,-0.09);
  cel(ctx, poly([[17,-21],[16,-33],[23,-27],[29,-24],[35,-20],[31,-15],[21,-14]]),trim,s);
  glowEye(ctx,27,-20,1.9,light,s);
}

function bat(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  const flap = idle(p,13)*7;
  ctx.translate(0,-19+idle(p,6)*3);
  cel(ctx, poly([[-7,-10],[-20,-29-flap],[-33,-23-flap],[-41,-7],[-25,-11],[-20,-5],[-10,-12]]),dark(body),s);
  cel(ctx, blob([[-19,-13],[-11,-22],[6,-24],[20,-16],[20,-10],[3,-5]]),body,s);
  cel(ctx, poly([[5,-15],[-9,1],[-31,6+flap],[-26,-4+flap],[-35,-10+flap],[-17,-22],[-6,-23]]),trim,s);
  lines(ctx, [[1,-14,-17,-13,-27,-6+flap],[-2,-14,-14,-7,-24,2+flap]],light,1.1,s);
  mark(ctx,p,s,a,2,-23,0.72,-0.1);
  flat(ctx, poly([[17,-17],[30,-15+p.act*2],[19,-12]]), trim,s);
  glowEye(ctx,16,-18,1.9,light,s);
}

function bulwark(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  for (const x of [-17,-10,10,17]) {
    const walk = stride(p,x);
    cel(ctx, limb([[x,-17],[x+walk,-9],[x+walk+2,-1]], 12,7),body,s);
  }
  cel(ctx, poly([[-28,-9],[-31,-24],[-19,-37],[-3,-38],[14,-34],[23,-25],[21,-14],[8,-8]]),trim,s);
  cel(ctx, poly([[-25,-20],[-16,-32],[-6,-28],[-9,-14]]),body,s);
  cel(ctx, poly([[-6,-29],[7,-33],[14,-25],[12,-16],[0,-14]]),body,s);
  mark(ctx,p,s,a,5,-29,1.02,-0.12);
  cel(ctx, limb([[12,-18],[23,-20],[31+p.act*5,-14]], 14,8),body,s);
  glowEye(ctx,24,-20,2.2,light,s);
}

function lantern(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  const sway = idle(p,5)*2;
  ctx.translate(0,-11+sway);
  for (const x of [-12,-4,6]) {
    cel(ctx, limb([[x,-17],[x-2+sway,-9],[x+sway,2-Math.abs(x)*.11]], 6,1.5),body,s);
  }
  const glass = diamond(0,-25,13+p.k*3,19);
  cel(ctx,glass,body,s);
  flat(ctx,diamond(0,-25,8,12),dark(body,0.5),s);
  glowEye(ctx,1,-25,4+p.k*2,light,s);
  lines(ctx, [[-12,-26,-2,-41,10,-30],[12,-26,3,-9,-9,-18]],trim,2.1,s);
  mark(ctx,p,s,a,8,-27,0.7,0.35);
}

function marionette(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  for (const [i,x] of [[0,-10],[1,8]]) {
    const walk = stride(p,i*3);
    cel(ctx, limb([[x,-26],[x+walk+3,-14],[x+walk,-2],[x+walk+7,-1]], 8,4),body,s);
  }
  const gain = p.act*8-p.k*4;
  cel(ctx, limb([[-7,-29],[-20,-26],[-25,-18],[-21,-9]], 9,4),dark(body),s);
  cel(ctx, poly([[-14,-14],[-22,-31],[-14,-42],[7,-42],[17,-26],[9,-15],[1,-11],[-3,-16]]),trim,s);
  cel(ctx, limb([[9,-32],[20+gain,-28],[23+gain,-18],[29+gain,-14]],9,4),body,s);
  cel(ctx, blob([[-6,-42],[-8,-54],[5,-57],[15,-50],[11,-40]]),body,s);
  mark(ctx,p,s,a,-3,-36,0.89,-0.24);
  glowEye(ctx,8,-49,2,light,s);
}

function shoal(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  for (const [i,x,y,r] of [[0,-14,-24,9],[1,0,-34,11],[2,12,-20,10]]) {
    const lift = sin(p.t*7+i*1.7)*4;
    cel(ctx, limb([[x-3,y+lift],[x-10,y+6+lift],[x-16,y+3+lift]],6,1.4),body,s);
    cel(ctx,ell(x,y+lift,r,r*.65,i/5), i===1 ? trim : body,s);
    glowEye(ctx,x+r*.48,y+lift-1,1.5,light,s);
  }
  mark(ctx,p,s,a,-2,-30,0.65);
}

function stinger(ctx, p, s, a) {
  const [body, trim, light] = a.colors;
  const pitch = idle(p,18)*7;
  ctx.translate(-p.k*4,-20+idle(p,7)*3);
  cel(ctx, blob([[-29,-12],[-19,-22],[-6,-23],[5,-15],[-4,-9],[-17,-8]]),trim,s);
  cel(ctx, poly([[-24,-13],[-37-p.act*5,-10],[-27,-6],[-18,-11]]),body,s);
  cel(ctx, ell(7,-17,10,7),body,s);
  cel(ctx, blob([[-5,-15],[-15,-35-pitch],[-4,-39-pitch],[4,-31],[4,-17]]),trim,s);
  cel(ctx, blob([[-4,-16],[-13,-13+pitch],[-19,-1+pitch],[-8,1+pitch],[7,-13]]),body,s);
  lines(ctx, [[-23,-16,-13,-19,-7,-16],[-22,-13,-14,-15,-8,-14]],light,1.1,s);
  mark(ctx,p,s,a,8,-18,0.66,0.36);
  glowEye(ctx,13,-17,1.8,light,s);
}

const bodies = { limpet, siphon, skater, mimic, burrower, piper, spinner, leaper, stalker, bat, bulwark, lantern, marionette, shoal, stinger };

export function drawQuestWildlife(ctx, pose, style, art) {
  if (pose.k > 0.2) glow(ctx, 8, -25, 23 + pose.k * 12, art.colors[2], pose.k * 0.35);
  bodies[art.shape](ctx, pose, style, art);
}
