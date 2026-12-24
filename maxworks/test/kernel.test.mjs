// node maxworks/test/kernel.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import loadOC from '../vendor/replicad_single.js';
import * as K from '../js/kernel.js';
import * as S from '../js/sketch.js';
import { SAMPLES, std, rect, crect } from '../js/samples.js';
await K.init(loadOC, readFileSync(new URL('../vendor/replicad_single.wasm', import.meta.url)));
let n = 0; const t = async (name, f) => { try { await f(); n++; console.log('ok  ', name); } catch (e) { process.exitCode = 1; console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 6).join(' ')); } };
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} statt ${b}`);
const sk = f => { const s = S.newSketch(); f(s); return s; };
const circle = (x, y, r) => sk(s => S.addEnt(s, { t: 'circle', o: S.addPt(s, x, y), r }));
const box = (w = 40, h = 30, d = 20) => [{ id: 'a', type: 'sketch', plane: std('XY'), sk: sk(s => crect(s, w, h)) }, { id: 'b', type: 'extrude', sketch: 'a', op: 'add', end: 'blind', depth: d }];
const run = async (features, preview) => { const r = await K.build({ features, preview }); return r; };
const clean = r => assert.deepEqual(r.errors, {});

await t('Solver: Rechteck voll bestimmt, Maß ändern', () => {
  const s = sk(s => crect(s, 40, 30)); assert.equal(S.analyse(s).dof, 0);
  s.cons.find(c => c.t === 'dist').v = 80; assert.ok(S.solve(s)); near(Math.max(...Object.values(s.pts).map(p => p[0])), 40);
});
await t('Solver: redundante und widersprüchliche Bedingung abgelehnt', () => {
  const s = sk(s => crect(s, 40, 30)), l = Object.keys(s.ents);
  assert.equal(S.tryCon(s, { t: 'par', e: [l[0], l[2]] }), 'redundant'); assert.equal(S.tryCon(s, { t: 'eq', e: [l[0], l[1]] }), 'conflict'); assert.equal(S.analyse(s).dof, 0);
});
await t('Solver: Winkel, Tangente, Symmetrie', () => {
  const s = S.newSketch(), a = S.addPt(s, 30, 2), b = S.addPt(s, 20, 15), l = S.addEnt(s, { t: 'line', a: 'O', b: a }), m = S.addEnt(s, { t: 'line', a: 'O', b });
  S.addCon(s, { t: 'H', e: [l] }); const d = S.initDim(s, { t: 'ang', e: [l, m] }); S.addCon(s, d); d.v = 60; assert.ok(S.solve(s)); near(Math.atan2(s.pts[b][1], s.pts[b][0]) * 180 / Math.PI, 60);
  const c = S.addEnt(s, { t: 'circle', o: S.addPt(s, 10, 30), r: 5 }); S.addCon(s, { t: 'tan', e: [l, c] }); assert.ok(S.solve(s)); near(s.pts[s.ents[c].o][1], s.ents[c].r);
});
await t('Trimmen: Linie an Kreis, Kreis an Linie', () => {
  const s = circle(0, 0, 10), c = Object.keys(s.ents)[0], l = S.addEnt(s, { t: 'line', a: S.addPt(s, -20, 0), b: S.addPt(s, 20, 0) });
  S.trim(s, l, [15, 0]); near(s.pts[s.ents[l].b][0], 10); S.trim(s, c, [0, -10]); assert.equal(s.ents[c].t, 'arc'); near(S.arcMid(s, s.ents[c])[1], 10);
  S.trim(s, l, [-15, 0]); assert.equal(S.profile(s).length, 1);
});
await t('Skizzenverrundung', () => { const s = sk(s => rect(s, 0, 0, 40, 30, false)); assert.equal(S.filletCorner(s, 'p1', 5), undefined); assert.equal(S.analyse(s).dof, 4); near(S.profile(s)[0].area, 1200 - (25 - Math.PI * 25 / 4), .2); });
await t('Quader: Volumen, Richtung, Topologie', async () => {
  const r = await run(box()); clean(r); near(r.props.vol, 24000); near(r.props.max[2], 20); assert.equal(r.topo.faces.length, 6); assert.equal(r.topo.edges.length, 12);
  for (const f of r.topo.faces) assert.ok(f.n[0] * f.c[0] + f.n[1] * f.c[1] + f.n[2] * (f.c[2] - 10) > 0, 'Normale zeigt nach außen');
  r.mesh.faces.forEach(([st], i) => { const v = r.mesh.idx[st] * 3, f = r.topo.faces[i]; near(f.n.reduce((a, x, k) => a + x * (r.mesh.pos[v + k] - f.c[k]), 0), 0); });
  r.mesh.edges.forEach(([st, ct], i) => { const e = r.topo.edges[i], p = [...r.mesh.lines.slice(st * 3, st * 3 + 3)]; near(Math.min(Math.hypot(...p.map((x, k) => x - e.a[k])), Math.hypot(...p.map((x, k) => x - e.b[k]))), 0); assert.ok(ct >= 2); });
});
await t('Ebenen XZ und YZ, Mitte', async () => {
  let r = await run([{ ...box()[0], plane: std('XZ') }, box()[1]]); near(r.props.max[1], 20); near(r.props.min[1], 0);
  r = await run([{ ...box()[0], plane: std('YZ') }, { ...box()[1], end: 'mid' }]); near(r.props.max[0], 10); near(r.props.min[0], -10); near(r.props.max[2], 20);
});
await t('Schnitt, Loch im Profil', async () => {
  let r = await run([...box(), { id: 'c', type: 'sketch', plane: std('XY'), sk: circle(0, 0, 5) }, { id: 'd', type: 'extrude', sketch: 'c', op: 'cut', end: 'through' }]); clean(r); near(r.props.vol, 24000 - Math.PI * 500);
  const s = box(); S.addEnt(s[0].sk, { t: 'circle', o: 'O', r: 5 }); r = await run(s); clean(r); near(r.props.vol, 24000 - Math.PI * 500);
});
await t('Skizze auf Fläche folgt Maßänderung', async () => {
  let r = await run(box()); const f = r.topo.faces.find(x => x.n[2] > .9), ref = { ...f, count: 6 };
  const top = [{ id: 'c', type: 'sketch', plane: { k: 'face', ref }, sk: circle(5, 5, 4) }, { id: 'd', type: 'extrude', sketch: 'c', op: 'add', end: 'blind', depth: 5 }];
  r = await run([...box(40, 30, 35), ...top]); clean(r); near(r.props.max[2], 40); near(r.props.vol, 42000 + Math.PI * 80);
});
await t('Verrundung und Fase folgen Maßänderung', async () => {
  let r = await run(box()); const e = r.topo.edges.filter(x => x.d && Math.abs(x.d[2]) > .9).map(x => ({ ...x, count: 12 })); assert.equal(e.length, 4);
  for (const d of [20, 50]) { r = await run([...box(60, 30, d), { id: 'f', type: 'fillet', r: 4, edges: e }]); clean(r); near(r.props.vol, (1800 - (4 - Math.PI) * 16) * d); }
  r = await run([...box(), { id: 'f', type: 'chamfer', r: 2, edges: [e[0]] }]); clean(r); near(r.props.vol, 24000 - 40);
  r = await run([...box(), { id: 'f', type: 'fillet', r: 100, edges: e }]); assert.ok(r.errors.f); near(r.props.vol, 24000);
});
await t('Wandung nach innen', async () => { let r = await run(box()); const f = r.topo.faces.find(x => x.n[2] > .9); r = await run([...box(), { id: 's', type: 'shell', t: 2, faces: [{ ...f, count: 6 }] }]); clean(r); near(r.props.vol, 24000 - 36 * 26 * 18); near(r.props.max[0], 20); });
await t('Rotation, Teilwinkel, Achsenschnitt', async () => {
  const s = sk(s => rect(s, 10, 0, 5, 20)), f = a => [{ id: 'a', type: 'sketch', plane: std('XY'), sk: s }, { id: 'b', type: 'revolve', sketch: 'a', op: 'add', axis: 'y', angle: a }];
  let r = await run(f(360)); clean(r); near(r.props.vol, Math.PI * 125 * 20); r = await run(f(90)); near(r.props.vol, Math.PI * 125 * 5);
  r = await run([box()[0], { id: 'b', type: 'revolve', sketch: 'a', op: 'add', axis: 'y', angle: 360 }]); assert.match(r.errors.b, /Drehachse/);
});
await t('Bohrungsassistent', async () => {
  const pt = sk(s => S.addEnt(s, { t: 'point', a: S.addPt(s, 5, 5) })), h = o => [...box(), { id: 'p', type: 'plane', base: std('XY'), off: 20 }, { id: 'c', type: 'sketch', plane: { k: 'feat', id: 'p' }, sk: pt }, { id: 'h', type: 'hole', sketch: 'c', kind: 'simple', d: 6, end: 'through', ...o }];
  let r = await run(h({})); clean(r); near(r.props.vol, 24000 - Math.PI * 180); assert.equal(r.preview, undefined);
  r = await run(h({ kind: 'cbore', d2: 10, h2: 4 })); clean(r); near(r.props.vol, 24000 - Math.PI * (9 * 16 + 25 * 4));
  r = await run(h({ kind: 'csk', d2: 12 })); clean(r); near(r.props.vol, 24000 - Math.PI * (9 * 17 + (36 + 18 + 9)));
  r = await run(h({ end: 'blind', depth: 10 })); clean(r); near(r.props.vol, 24000 - Math.PI * (90 + 3 * 3 * Math.tan(31 * Math.PI / 180)));
});
await t('Muster und Spiegeln', async () => {
  const c = [{ id: 'c', type: 'sketch', plane: std('XY'), sk: circle(10, 0, 2) }, { id: 'd', type: 'extrude', sketch: 'c', op: 'cut', end: 'both' }], v = Math.PI * 80;
  let r = await run([...box(), ...c, { id: 'e', type: 'cpattern', feats: ['d'], axis: std('Z'), n: 4, angle: 360 }]); clean(r); near(r.props.vol, 24000 - 4 * v);
  r = await run([...box(), ...c, { id: 'e', type: 'lpattern', feats: ['d'], dir: std('X'), n: 3, gap: 8, flip: true, two: true, dir2: std('Y'), n2: 2, gap2: 9 }]); clean(r); near(r.props.vol, 24000 - 6 * v);
  r = await run([...box(), ...c, { id: 'e', type: 'mirror', feats: ['d'], plane: std('YZ') }]); clean(r); near(r.props.vol, 24000 - 2 * v);
  r = await run([...box(), { id: 'e', type: 'mirror', body: true, plane: std('XY') }]); clean(r); near(r.props.vol, 48000); assert.equal(r.topo.faces.length, 6);
});
await t('Austragung und Ausformung', async () => {
  const p = sk(s => { const a = S.addPt(s, 0, 30), o = S.addPt(s, 20, 30), b = S.addPt(s, 20, 50); S.addEnt(s, { t: 'line', a: 'O', b: a }); S.addEnt(s, { t: 'arc', o, a: b, b: a }); });
  let r = await run([{ id: 'a', type: 'sketch', plane: std('XZ'), sk: circle(0, 0, 3) }, { id: 'p', type: 'sketch', plane: std('XY'), sk: p }, { id: 's', type: 'sweep', sketch: 'a', path: 'p', op: 'add' }]); clean(r); near(r.props.vol, Math.PI * 9 * (30 + Math.PI * 10), 1);
  r = await run([box()[0], { id: 'p', type: 'plane', base: std('XY'), off: 30 }, { id: 'c', type: 'sketch', plane: { k: 'feat', id: 'p' }, sk: circle(0, 0, 8) }, { id: 'l', type: 'loft', sketches: ['a', 'c'], op: 'add' }]); clean(r); near(r.props.max[2], 30); assert.ok(r.props.vol > 5000 && r.props.vol < 36000);
});
await t('Vorschau, Unterdrücken, offene Skizze', async () => {
  let r = await run([box()[0]], { ...box()[1] }); assert.equal(r.preview.kind, 'tool'); assert.ok(r.preview.mesh.idx.length); assert.equal(r.mesh, undefined);
  r = await run([box()[0], { ...box()[1], off_: true }]); assert.equal(r.mesh, undefined);
  r = await run([{ id: 'a', type: 'sketch', plane: std('XY'), sk: sk(s => S.addEnt(s, { t: 'line', a: 'O', b: S.addPt(s, 9, 9) })) }, box()[1]]); assert.match(r.errors.b, /offene Kontur/);
});
for (const k in SAMPLES) await t('Beispiel ' + k, async () => {
  const d = SAMPLES[k](); for (const f of d.features) if (f.sk) { const c = structuredClone(f.sk); assert.ok(S.solve(c)); assert.equal(S.analyse(c).dof, 0, f.name + ' nicht voll bestimmt'); }
  const r = await run(d.features); clean(r); assert.equal(r.props.solids, 1); console.log('      ', Math.round(r.props.vol), 'mm³', r.topo.faces.length, 'Flächen');
});
await t('Export STEP/STL, STEP-Import, Projektion, Messen', async () => {
  await run(box()); const step = await K.exportAs({ fmt: 'step', name: 'T' }), stl = await K.exportAs({ fmt: 'stl', zup: true }), txt = new TextDecoder().decode(step);
  assert.match(txt, /^ISO-10303-21/); assert.equal(new DataView(stl.buffer).getUint32(80, true), 12); let z = -1e9; for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) z = Math.max(z, new DataView(stl.buffer).getFloat32(84 + i * 50 + 12 + j * 12 + 8, true)); near(z, 15);
  const p = K.project(); assert.equal(p.views.front.vis.length, 4); const xs = p.views.front.vis.flat().map(q => q[0]); near(Math.max(...xs), 20); const ys = p.views.top.vis.flat().map(q => q[1]); near(Math.min(...ys), -20); assert.equal(p.views.iso.vis.length, 9);
  near(K.measure({ a: { k: 'face', i: 0 }, b: { k: 'face', i: 0 } }), 0);
  const r = await run([{ id: 'i', type: 'import', fmt: 'step', data: txt }]); clean(r); near(r.props.vol, 24000);
});
console.log(n + ' bestanden');
