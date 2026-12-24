// node maxworks/test/kernel.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import loadOC from '../vendor/replicad_single.js';
import * as K from '../js/kernel.js';
import * as S from '../js/sketch.js';
import { SAMPLES, std, rect, crect } from '../js/samples.js';
const fb = readFileSync(new URL('../fonts/inter-600.woff', import.meta.url)); await K.init(loadOC, readFileSync(new URL('../vendor/replicad_single.wasm', import.meta.url)), fb.buffer.slice(fb.byteOffset, fb.byteOffset + fb.length));
import { calc, applyVars, useCfg, snapCfg } from '../js/vars.js'; import * as A from '../js/asm.js'; import { TOOLBOX, sampleAsm } from '../js/parts.js';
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
await t('Variablen und Konfigurationen', async () => {
  near(calc('2*Breite+sqrt(16)^2', { Breite: 5 }), 26); assert.ok(isNaN(calc('foo+1'))); near(calc('25 mm / 2'), 12.5); near(calc('-2^2'), -4); near(calc('sin(30)'), .5);
  const d = { features: box(), vars: [{ n: 'B', e: '60' }, { n: 'H', e: 'B/2' }] }, c = d.features[0].sk.cons.filter(c => c.t === 'dist'); c[0].x = 'B'; c[1].x = 'H'; d.features[1].x = { depth: 'H-10' }; d.features[0].name = 'S'; assert.deepEqual(applyVars(d), []);
  let r = await run(d.features); near(r.props.vol, 60 * 30 * 20); d.configs = [{ n: 'A', ...snapCfg(d) }, { n: 'B', ...snapCfg(d) }]; d.cfg = 0; useCfg(d, 1); d.vars[0].e = '100'; applyVars(d); r = await run(d.features); near(r.props.vol, 100 * 50 * 40); useCfg(d, 0); applyVars(d); r = await run(d.features); near(r.props.vol, 36000);
});
await t('Dünnwand offen/geschlossen, Bis Fläche, Formschräge', async () => {
  let r = await run([box()[0], { ...box()[1], thin: true, tw: 2 }]); clean(r); near(r.props.vol, (1200 - 36 * 26) * 20);
  const L = sk(s => { const a = S.addPt(s, 0, 0), b = S.addPt(s, 30, 0), c = S.addPt(s, 30, 20); S.addEnt(s, { t: 'line', a, b }); S.addEnt(s, { t: 'line', a: b, b: c }); }); r = await run([{ ...box()[0], sk: L }, { ...box()[1], thin: true, tw: 2 }]); clean(r); near(r.props.vol, 100 * 20);
  r = await run(box()); const top = { ...r.topo.faces.find(x => x.n[2] > .9), count: 6 }; const two = [{ id: 'c', type: 'sketch', plane: std('XY'), sk: circle(40, 0, 5) }, { id: 'd', type: 'extrude', sketch: 'c', op: 'add', end: 'face', toFace: top }]; r = await run([...box(40, 30, 33), ...two]); clean(r); near(r.props.vol, 39600 + Math.PI * 25 * 33);
  const q = Math.tan(5 * Math.PI / 180) * 20; r = await run([box()[0], { ...box()[1], ta: 5 }]); clean(r); const w = 40 - 2 * q, h = 30 - 2 * q; near(r.props.vol, 20 / 6 * (1200 + w * h + 4 * (20 + w / 2) * (15 + h / 2)), .01); r = await run([box()[0], { ...box()[1], ta: 5, flip: true }]); clean(r); near(r.props.vol, 20 / 6 * (1200 + w * h + 4 * (20 + w / 2) * (15 + h / 2)), .01);
  r = await run(box()); const f = r.topo.faces.filter(x => Math.abs(x.n[2]) < .1).map(x => ({ ...x, count: 6 })); r = await run([...box(), { id: 'f', type: 'draft', faces: f, plane: std('XY'), angle: 5 }]); clean(r); near(r.props.vol, 20 / 6 * (1200 + w * h + 4 * (20 + w / 2) * (15 + h / 2)), .01);
});
await t('Text prägen und gravieren, Skalieren', async () => {
  const tx = { id: 't', type: 'text', plane: { k: 'face', ref: { type: 'PLANE', c: [0, 0, 20], n: [0, 0, 1], i: -1, count: -1 } }, text: 'Max 8', size: 8, depth: 1, op: 'add' }; let r = await run([...box(), tx]); clean(r); assert.ok(r.props.vol > 24020); near(r.props.max[2], 21); r = await run([...box(), { ...tx, op: 'cut' }]); clean(r); assert.ok(r.props.vol < 23980); r = await run([...box(), { id: 's', type: 'scale', k: 2 }]); near(r.props.vol, 192000);
});
await t('Spline und Offset', async () => {
  const s = S.newSketch(), P = [[20, 0], [0, 20], [-20, 0], [0, -20]].map(p => S.addPt(s, ...p)); S.addEnt(s, { t: 'spline', a: P[0], m: P.slice(1), b: P[0] }); let r = await run([{ ...box()[0], sk: s }, box()[1]]); clean(r); assert.ok(Math.abs(r.props.vol / 20 - 1200) < 130, r.props.vol / 20); near(r.props.vol / 20, S.profile(s)[0].area, 4);
  const m = S.newSketch(), a = S.addPt(m, 0, 0), b = S.addPt(m, 30, 0), c = S.addPt(m, 15, 12); S.addEnt(m, { t: 'line', a, b }); S.addEnt(m, { t: 'spline', a: b, m: [c], b: a }); r = await run([{ ...box()[0], sk: m }, box()[1]]); clean(r); assert.ok(r.props.vol > 0);
  const o = sk(s => rect(s, 0, 0, 40, 30, false)); assert.equal(S.offsetEnt(o, Object.keys(o.ents)[1], 5), undefined); let A2 = S.profile(o).map(l => l.area).sort((x, y) => x - y); near(A2[1], 2000); S.filletCorner(o, 'p1', 6); assert.equal(S.offsetEnt(o, Object.keys(o.ents)[0], -3), undefined); A2 = S.profile(o).map(l => l.area).sort((x, y) => x - y); near(A2[0], 34 * 24 - (9 - Math.PI * 9 / 4), .1); assert.match(S.offsetEnt(o, Object.keys(o.ents)[0], -40), /größer|groß|passt/);
});
for (const k in TOOLBOX) await t('Normteil ' + TOOLBOX[k].n, async () => { const b = TOOLBOX[k], d = b.make(b.size ? Object.keys(b.size).at(-1) : '', Object.fromEntries(b.num.map(x => [x[0], x[2]]))), r = await run(d.features); clean(r); assert.equal(r.props.solids, 1); });
const load = async d => K.asmParts({ parts: Object.fromEntries(Object.entries(d.parts).map(([k, p]) => [k, p.features])), have: [] });
await t('Baugruppe: Beispiel, Verknüpfungen, Freiheitsgrade, Ziehen', async () => {
  const d = sampleAsm(), P = await load(d); for (const c of d.comps) if (!c.fixed) { c.t = c.t.map((x, i) => x + 15 + 7 * i); c.q = [0, .2588, 0, .9659]; } assert.equal(A.solveAsm(d, P), null); near(d.comps[1].t[1], 62, 1e-3); near(d.comps[1].t[2], 0, 1e-3); near(d.comps[3].t[1], 5.4, 1e-3); near(d.comps[3].t[2], 18, 1e-3); assert.equal(A.dofAsm(d, P), 5);
  assert.deepEqual(K.interference({ comps: d.comps }), []); d.comps[2].t[1] -= 3; d.comps[2].t[0] += 5; const x = K.interference({ comps: d.comps }); assert.equal(x.length, 1); assert.equal(x[0].b, 'k3'); A.solveAsm(d, P);
  const m = A.merge(d, P, () => 1); assert.equal(m.props.solids, 6); near(m.props.vol, P.p1.props.vol + P.p2.props.vol + 4 * P.p3.props.vol, 1); assert.equal(m.topo.faces.length, m.mesh.faces.length); d.mates = d.mates.filter(q => q.id !== 'm2'); d.comps[1].t = [30, 80, 25]; A.solveAsm(d, P, 'k2'); near(d.comps[1].t[0], 0, 1e-3); near(d.comps[1].t[2], 25, .5);
  const st = new TextDecoder().decode(await K.exportAs({ fmt: 'step', comps: d.comps })); assert.equal(st.match(/MANIFOLD_SOLID_BREP\(/g).length, 6); assert.ok(K.project({ comps: d.comps }).views.front.vis.length > 10);
});
await t('Baugruppe: neue Verknüpfung, Umkehren, Widerspruch, Winkel, Tangente', async () => {
  const part = { features: box(20, 20, 20) }, cyl = TOOLBOX.shaft.make('', { d: 10, l: 30 }), d = { parts: { a: part, b: cyl }, comps: [{ id: 'k1', pid: 'a', t: [0, 0, 0], q: [0, 0, 0, 1], fixed: true }, { id: 'k2', pid: 'a', t: [50, 5, 5], q: [0, 0, .3827, .9239] }, { id: 'k3', pid: 'b', t: [-40, 0, 0], q: [0, 0, 0, 1] }], mates: [] }, P = await load(d), F = (c, pid, n) => ({ c, k: 'face', ref: { ...P[pid].topo.faces.find(f => f.type === 'PLANE' && f.n.every((x, i) => Math.abs(x - n[i]) < .01)), count: P[pid].topo.faces.length } });
  const add = (m, fl) => { d.mates.push(m); A.prepare(d, P, m, fl); return A.solveAsm(d, P); }; assert.equal(add({ t: 'coin', a: F('k1', 'a', [0, 0, 1]), b: F('k2', 'a', [0, 0, 1]) }), null); let m = A.merge(d, P, () => 1); near(m.props.max[2], 40, .01); d.mates.pop(); assert.equal(add({ t: 'coin', al: -1, a: F('k1', 'a', [0, 0, 1]), b: F('k2', 'a', [0, 0, 1]) }, true), null); m = A.merge(d, P, () => 1); near(m.props.max[2], 20, .01);
  assert.match(add({ t: 'dist', v: 7, a: F('k1', 'a', [0, 0, 1]), b: F('k2', 'a', [0, 0, 1]) }), /widersprechen/); d.mates.pop(); assert.equal(add({ t: 'ang', v: 30, a: F('k1', 'a', [1, 0, 0]), b: F('k2', 'a', [1, 0, 0]) }), null); near(Math.abs(2 * Math.acos(Math.abs(d.comps[1].q[3])) * 180 / Math.PI), 30, .01);
  const cf = { c: 'k3', k: 'face', ref: { ...P.b.topo.faces.find(f => f.type === 'CYLINDRE'), count: 3 } }; assert.equal(add({ t: 'tan', a: F('k1', 'a', [0, 1, 0]), b: cf }), null); near(Math.abs(d.comps[2].t[1] - 10), 5, 1e-3);
});
await t('Ausrichtung passt sich nach Konzentrisch an', async () => {
  const d = { parts: { a: TOOLBOX.nut.make('M8'), b: TOOLBOX.washer.make('M8') }, comps: [{ id: 'k1', pid: 'a', t: [0, 0, 0], q: [0, 0, 0, 1], fixed: true }, { id: 'k2', pid: 'b', t: [40, 0, 0], q: [0, 0, 0, 1] }], mates: [] }, P = await load(d), F = (c, pid, f) => ({ c, k: 'face', ref: { ...P[pid].topo.faces.find(f), count: P[pid].topo.faces.length } }), top = f => f.type === 'PLANE' && f.n[1] > .9, bore = f => f.type === 'CYLINDRE' && f.r < 5;
  for (const m of [{ t: 'conc', a: F('k1', 'a', bore), b: F('k2', 'b', bore) }, { t: 'coin', a: F('k1', 'a', top), b: F('k2', 'b', top) }]) { d.mates.push(m); assert.equal(A.tryMate(d, P, m), null); } near(A.merge(d, P, () => 1).props.max[1], 8.4, 1e-3); assert.equal(A.dofAsm(d, P), 1);
});
console.log(n + ' bestanden');
