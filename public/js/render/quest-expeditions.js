import { BARGE, QUEST_CLEARINGS, SLUICE, WEBBED_HALL } from '../sim/quest-adventures.js';
import { alpha } from './art.js';
import { TAU, cel, ell, lines, poly, style } from './inkkit.js';

const GOLD = '#ffd590', RED = '#ef987b', MINT = '#ade2c9';
const ink = style(2.1, false);

function path(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
}

function glow(ctx, x, y, width, color, intensity) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, width);
  light.addColorStop(0, alpha(color, intensity));
  light.addColorStop(1, alpha(color, 0));
  ctx.fillStyle = light;
  ctx.fillRect(x - width, y - width, width * 2, width * 2);
}

export function drawExpeditionGround(ctx, data, boats, t, show, seen) {
  ctx.save();
  for (const site of QUEST_CLEARINGS) {
    if (!seen(site, site.radius)) continue;
    glow(ctx, site.x, site.y, site.radius, '#321d35', 0.35);
    for (let i = 0; i < 19; i++) {
      const a = i * 2.399963 + t * 0.07;
      const r = site.radius * (0.25 + (i * 29 % 71) / 100);
      const x = site.x + Math.cos(a) * r + Math.sin(t + i) * 22;
      const y = site.y + Math.sin(a) * r + Math.cos(t * 0.7 + i) * 18;
      ctx.fillStyle = alpha(i % 3 ? '#e4bc7d' : '#d79380', 0.19 + 0.22 * (1 + Math.sin(t * 1.5 + i)));
      ctx.beginPath(); ctx.ellipse(x, y, 2 + i % 4, 1.5 + (i % 3), a, 0, TAU); ctx.fill();
    }
  }

  if (seen(BARGE.dock, 3100)) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const [i, route] of BARGE.routes.entries()) {
      const chosen = data.escort?.route === i, choosing = data.escort?.route === -1;
      path(ctx, route.path);
      ctx.strokeStyle = i === 0 ? '#243f40b5' : '#294b45a5';
      ctx.lineWidth = i === 0 ? 96 : 61;
      ctx.stroke();
      ctx.strokeStyle = alpha(i === 0 ? '#a5e1cc' : '#dbc898', chosen ? 0.49 : 0.19);
      ctx.lineWidth = chosen ? 4 : 2;
      ctx.setLineDash([26, 27]);
      ctx.lineDashOffset = -t * 34;
      ctx.stroke();
      ctx.setLineDash([]);
      if (choosing) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 3);
        show(route.choice.x, route.choice.y, i === 0 ? RED : GOLD, 80 + 5 * pulse);
      }
    }
  }

  for (const [id, boat] of boats) {
    if (!seen(boat, BARGE.radius)) continue;
    const [x, y, angle] = [boat.x, boat.y, boat.angle];
    const color = boat.hp < 45 ? RED : GOLD;
    glow(ctx, x, y, id === data.id ? BARGE.radius : 155, color, 0.20);
    if (id === data.id) show(x, y, color, BARGE.radius);
    for (let i = 0; i < 6; i++) {
      const f = (t * 0.7 + i / 6) % 1, drift = 48 + 112 * f;
      ctx.strokeStyle = alpha(MINT, 0.5 * (1 - f));
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(x - Math.cos(angle) * drift, y - Math.sin(angle) * drift, 12 + 29 * f, 21 + 38 * f, angle, 1.65, 4.65);
      ctx.stroke();
    }
  }

  if (seen(SLUICE.wheel, 1600)) {
    const { x, y } = SLUICE.wheel;
    const open = data.passages?.includes('sluice');
    ctx.strokeStyle = open ? '#4a756589' : '#203b43cc';
    ctx.lineWidth = open ? 30 : 64;
    path(ctx, [{ x: x - 440, y: y + 380 }, { x: x - 190, y: y + 134 }, { x, y }, { x: x + 320, y: y - 315 }]);
    ctx.stroke();
    ctx.strokeStyle = alpha(MINT, open ? 0.38 : 0.19);
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 23]);
    ctx.lineDashOffset = -t * (open ? 76 : 26);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [i, p] of SLUICE.lanterns.entries()) glow(ctx, p.x, p.y, 68, MINT, 0.28 + Math.sin(t * 3 + i) * 0.075);
  }
  if (data.web && seen(WEBBED_HALL, 1200)) {
    for (const [i, nest] of WEBBED_HALL.nests.entries()) {
      const from = { x: WEBBED_HALL.winch.x, y: WEBBED_HALL.winch.y - i * 12 };
      ctx.strokeStyle = alpha('#d8c3ec', data.web.cut ? 0.22 : 0.48);
      ctx.lineWidth = data.web.cut ? 1.7 : 2.5;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      if (data.web.cut) {
        ctx.lineTo(from.x + 35, from.y - 41);
        ctx.moveTo(nest.x - 20, nest.y + 37);
        ctx.lineTo(nest.x, nest.y);
      } else {
        const sag = 25 + Math.sin(t * 5 + i) * 12;
        ctx.quadraticCurveTo((nest.x + from.x) / 2 + sag, (nest.y + from.y) / 2 + 38, nest.x, nest.y);
      }
      ctx.stroke();
    }
  }
  if (data.action) {
    const { x, y } = data.action;
    if (seen({ x, y }, 100)) show(x, y, GOLD, 69 + 5 * Math.sin(t * 4));
  }
  ctx.restore();
}

export function expeditionProps(data, boats, seen, t) {
  const props = [];
  const push = (kind, p, extra = {}) => {
    if (seen(p, 145)) props.push({ y: p.y, expedition: { kind, ...p, ...extra } });
  };

  for (const site of QUEST_CLEARINGS) {
    push('flag', { x: site.x - site.radius - 45, y: site.y - 70 });
    push('flag', { x: site.x + site.radius + 35, y: site.y + 75 });
    push('flag', { x: site.x + 58, y: site.y + site.radius + 70 });
  }
  for (const boat of boats.values()) push('boat', boat);
  if (!data.escort && !data.passages?.includes('barge')
    && ![...boats.values()].some((p) => Math.hypot(p.x - BARGE.dock.x, p.y - BARGE.dock.y) < 110)) {
    push('boat', BARGE.dock, { angle: -0.20, hp: 100 });
  }
  push('lantern', BARGE.dock, { color: GOLD });
  push('lantern', BARGE.landing, { color: GOLD });
  if (data.escort?.route === -1) BARGE.routes.forEach(({ choice }, i) => push('lantern', choice, { color: i ? GOLD : RED }));
  SLUICE.lanterns.forEach((p) => push('lantern', p, { color: MINT }));
  push('wheel', SLUICE.wheel, { open: data.passages?.includes('sluice'), color: MINT });
  if (data.passages?.includes('sluice')) SLUICE.entrances.forEach((p) => push('arch', p, { color: MINT }));
  if (data.web) {
    const { freed, cut } = data.web;
    push('cage', WEBBED_HALL.scouts, { freed: freed !== null });
    push('wheel', WEBBED_HALL.winch, { open: cut, color: '#d9c1ee' });
    for (const p of WEBBED_HALL.postern) push('arch', p, { color: freed === null ? '#ad8097' : GOLD });
    if (freed !== null && freed < 1) for (let i = 0; i < 3; i++) {
      const k = Math.max(0, freed * (1 + i * 0.12) - i * 0.14), end = WEBBED_HALL.postern[0];
      const x = WEBBED_HALL.scouts.x + (end.x - WEBBED_HALL.scouts.x) * k;
      const y = WEBBED_HALL.scouts.y + Math.sin(t * 5 + i) * 7 + i * 12 - 12;
      push('scout', { x, y }, { phase: t * 18 + i });
    }
  }
  return props;
}

export function drawExpeditionProp(ctx, arena, prop) {
  const [x, y] = arena.project(prop.x, prop.y, 0);
  const z = arena.cam.zoom, t = arena.time;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(z, z);
  if (prop.kind === 'boat') {
    const a = prop.angle, bob = Math.sin(t * 3.5) * 2.5;
    const p = (u, v, h = 0) => {
      const [sx, sy] = arena.project(prop.x + u * Math.cos(a) - v * Math.sin(a), prop.y + u * Math.sin(a) + v * Math.cos(a), h + bob);
      return [(sx - x) / z, (sy - y) / z];
    };
    cel(ctx, poly([p(-55, -24), p(41, -26), p(67, 0), p(41, 26), p(-55, 24), p(-65, 0)]), '#874d3a', ink, 4, 2);
    cel(ctx, poly([p(-53, -18, 8), p(38, -19, 8), p(61, 0, 8), p(38, 19, 8), p(-53, 18, 8), p(-62, 0, 8)]), '#ae7957', ink, 3, 1.4);
    for (let i = -42; i <= 30; i += 12) lines(ctx, [[...p(i, -17, 8), ...p(i + 1, 17, 8)]], '#613a32bb', 1.4, ink);
    for (const u of [34, -41]) {
      const [lx, ly] = p(u, 4, 42);
      lines(ctx, [[...p(u, 4, 6), lx, ly]], '#493039', 4, ink);
      lantern(ctx, lx, ly, GOLD, t + u);
    }
    if (prop.hp < 100) {
      ctx.fillStyle = '#261b28';
      ctx.fillRect(-33, 24, 66, 6);
      ctx.fillStyle = prop.hp < 40 ? RED : GOLD;
      ctx.fillRect(-32, 25, 64 * prop.hp / 100, 4);
    }
  } else if (prop.kind === 'lantern') {
    lines(ctx, [[0, 2, 1, -53, -8, -53]], '#46373a', 4.5, ink);
    lantern(ctx, -8, -42, prop.color, t + prop.x);
  } else if (prop.kind === 'flag') {
    lines(ctx, [[1, 4, -3, -68]], '#553c38', 6, ink);
    const wave = Math.sin(t * 5 + prop.x) * 7;
    cel(ctx, poly([[-4, -63], [31 + wave, -59], [22 + wave * 0.6, -52], [33 + wave, -38], [-4, -43]]), '#a35c4e', ink);
    lines(ctx, [[7, -54, 15, -49, 8, -45]], '#f0bd97', 2, ink);
  } else if (prop.kind === 'scout') {
    const stride = Math.sin(prop.phase) * 5;
    lines(ctx, [[-3, -8, -3 + stride, 0], [3, -8, 3 - stride, 0]], '#b99277', 3, ink);
    cel(ctx, poly([[-6, -18], [5, -18], [9, -6], [-8, -6]]), '#648d83', ink);
    cel(ctx, ell(0, -20, 7, 8), '#e3c7a2', ink);
  } else if (prop.kind === 'arch') {
    lines(ctx, [[-18, 3, -18, -33, -10, -48, 11, -48, 20, -33, 20, 3]], '#6c626d', 11, ink);
    lantern(ctx, 0, -38, prop.color, t);
  } else if (prop.kind === 'wheel') {
    cel(ctx, poly([[-22, 3], [-18, -42], [19, -42], [25, 3]]), '#615b64', ink);
    cel(ctx, ell(0, -22, 21, 17), prop.open ? '#465853' : '#716451', ink, 2, 1);
    const spin = t * (prop.open ? 0.45 : 1.7);
    for (let i = 0; i < 5; i++) {
      const a = spin + i * TAU / 5;
      lines(ctx, [[0, -22, Math.cos(a) * 20, -22 + Math.sin(a) * 16]], prop.color, 2.5, ink);
    }
  } else {
    cel(ctx, poly([[-30, 0], [-27, -33], [-14, -47], [19, -43], [29, -27], [27, 0]]), prop.freed ? '#423b42' : '#6f5c56', ink);
    for (let i = -18; i <= 20; i += 10) lines(ctx, [[i, -2, i + 3, -34]], '#a88675', 2.8, ink);
    if (!prop.freed) lantern(ctx, 0, -19, GOLD, t);
  }
  ctx.restore();
}

function lantern(ctx, x, y, color, t) {
  glow(ctx, x, y, 24, color, 0.35 + Math.sin(t * 8) * 0.12);
  cel(ctx, poly([[x - 4, y - 6], [x + 4, y - 6], [x + 6, y + 3], [x, y + 7], [x - 6, y + 3]]), color, ink, 1, 1.4);
}
