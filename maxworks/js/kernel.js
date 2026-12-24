// Geometriekern: wertet den Feature-Baum mit OpenCascade (über replicad) aus.
import * as R from '../vendor/replicad.js';
import { profile, path, chainsOf, offsetSegs } from './sketch.js';

import { V, dist, find } from './topo.js';
import * as X from './special.js';
import { printCheck } from './print.js';
import { fem } from './fem.js';
const tup = v => v.toTuple ? v.toTuple() : v;
export function frameOf(n, c) {
  n = V.norm(n).map(x => Math.abs(x) < 1e-12 ? 0 : x);
  const x = Math.abs(n[1]) > .9 ? V.norm(V.add([1, 0, 0], n, -n[0])) : V.norm(V.cross([0, 1, 0], n));
  return { o: n.map(k => k * V.dot(n, c)), x, y: V.cross(n, x), n };
}
export const STD = { XY: frameOf([0, 0, 1], [0, 0, 0]), XZ: frameOf([0, 1, 0], [0, 0, 0]), YZ: frameOf([1, 0, 0], [0, 0, 0]) };
export const to3 = (f, p, h = 0) => V.add(V.add(V.add(f.o, f.x, p[0]), f.y, p[1]), f.n, h);
const plane = (f, h = 0) => new R.Plane(V.add(f.o, f.n, h), f.x, f.n);

/* ---- Topologie-Infos und Wiederfinden nach Maßänderungen ---- */
function circ3(a, b, c) {
  const u = V.add(b, a, -1), v = V.add(c, a, -1), n = V.cross(u, v), d = 2 * V.dot(n, n);
  const o = V.add(a, V.add(V.cross(n, u).map(x => x * V.dot(v, v)), V.cross(v, n).map(x => x * V.dot(u, u))).map(x => x / d));
  return { o, r: dist(o, a), n: V.norm(n) };
}
function edgeInfo(e, i) {
  const g = { i, type: e.geomType, len: e.length, a: tup(e.pointAt(0)), c: tup(e.pointAt(.5)), b: tup(e.pointAt(1)) };
  if (g.type === 'CIRCLE') { const k = circ3(g.a, tup(e.pointAt(.3)), tup(e.pointAt(.6))); g.o = k.o; g.r = k.r; g.n = k.n; }
  if (g.type === 'LINE') g.d = V.norm(V.add(g.b, g.a, -1));
  return g;
}
function faceInfo(f, i) {
  const g = { i, type: f.geomType, c: tup(f.center), area: R.measureArea(f) };
  try { g.n = V.norm(tup(f.normalAt())); } catch { g.n = [0, 0, 1]; }
  if (g.type === 'CYLINDRE') { const e = f.edges.find(e => e.geomType === 'CIRCLE'); if (e) { const k = edgeInfo(e, 0); g.ax = { o: k.o, d: k.n, r: k.r }; g.r = k.r; } }
  return g;
}
const topo = st => st.topo ||= { faces: st.shape ? st.shape.faces.map(faceInfo) : [], edges: st.shape ? st.shape.edges.map(edgeInfo) : [] };

/* ---- Bausteine ---- */
const penOf = segs => { const p = R.draw(segs[0].p); for (const g of segs) { if (g.t === 'line') p.lineTo(g.q); else if (g.t === 'bez') g.bz.forEach(([a, b, c]) => p.cubicBezierCurveTo(c, a, b)); else p.threePointsArcTo(g.q, g.m); } return p.close(); };
/** Dünnwandiges Profil: Wand innen an geschlossener Kontur, mittig an offener. */
function thinDrawing(sk, w) {
  pos(w, 'Die Wandstärke'); const c = chainsOf(sk);
  if (c.length === 1 && !c[0].closed) {
    const L = offsetSegs(c[0].segs, w / 2, false), Q = offsetSegs(c[0].segs, -w / 2, false).reverse().map(g => ({ ...g, p: g.q, q: g.p }));
    return penOf([...L, { t: 'line', p: L.at(-1).q, q: Q[0].p }, ...Q, { t: 'line', p: Q.at(-1).q, q: L[0].p }]);
  }
  const d = drawing(sk), i = d.offset(-w); return d.cut(i);
}
function drawing(sk) {
  let d = null;
  for (const l of profile(sk)) {
    let x;
    if (l.circle) x = R.drawCircle(l.circle.r).translate(...l.circle.o);
    else x = penOf(l.segs);
    d = !d ? x : l.depth % 2 ? d.cut(x) : d.fuse(x);
  }
  return d;
}
function wire3(f, c) {
  if (c.circle) return R.assembleWire([R.makeCircle(c.circle.r, to3(f, c.circle.o), f.n)]);
  return R.assembleWire(c.segs.flatMap(g => g.t === 'bez' ? g.bz.map(([a, b, e], i) => R.makeBezierCurve([i ? g.bz[i - 1][2] : g.p, a, b, e].map(p => to3(f, p)))) : g.t === 'line' ? R.makeLine(to3(f, g.p), to3(f, g.q)) : R.makeThreePointArc(to3(f, g.p), to3(f, g.m), to3(f, g.q))));
}
const diag = st => { if (!st.shape) return 1000; const [a, b] = st.shape.boundingBox.bounds; return dist(a, b) + V.len(a) + V.len(b) + 10; };
const pos = (v, n) => { if (!(v > 0)) throw Error(n + ' muss größer als 0 sein.'); return v; };

function getSketch(st, id) {
  const s = st.sk[id]; if (!s) throw Error('Keine gültige Skizze gewählt.'); return s;
}
function getFrame(st, ref) {
  if (!ref) throw Error('Keine Ebene gewählt.');
  if (ref.k === 'std') return STD[ref.v];
  if (ref.k === 'feat') { const f = st.frames[ref.id]; if (!f) throw Error('Referenzebene fehlt.'); return f; }
  const g = topo(st).faces[find(topo(st).faces, ref.ref, 'Die Fläche')];
  if (g.type !== 'PLANE') throw Error('Die Fläche ist nicht eben.');
  return frameOf(g.n, g.c);
}
function getAxis(st, ref) {
  if (!ref) throw Error('Keine Achse oder Richtung gewählt.');
  if (ref.k === 'std') return { o: [0, 0, 0], d: { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }[ref.v] };
  const g = topo(st).edges[find(topo(st).edges, ref.ref, 'Die Kante')];
  if (g.type === 'LINE') return { o: g.a, d: g.d };
  if (g.type === 'CIRCLE') return { o: g.o, d: g.n };
  throw Error('Als Achse eine gerade oder kreisförmige Kante wählen.');
}
const vol = s => { try { return R.measureVolume(s); } catch { return 0; } };
function apply(st, tools) {
  for (const { op, s } of tools) {
    if (op === 'add') st.shape = st.shape ? st.shape.fuse(s) : s.clone();
    else {
      if (!st.shape) throw Error('Es gibt noch keinen Körper, von dem etwas abgezogen werden kann.');
      st.shape = op === 'cut' ? st.shape.cut(s) : st.shape.intersect(s);
    }
    if (!(vol(st.shape) > 1e-9)) throw Error('Das Feature würde den ganzen Körper entfernen.');
  }
}
function pickedTools(st, ids) {
  const t = (ids || []).flatMap(id => st.tools[id] || []);
  if (!t.length) throw Error('Mindestens ein Aufsatz-, Schnitt- oder Bohrungs-Feature wählen.');
  return t;
}
function modEdges(st, f, val, fn) {
  if (!st.shape) throw Error('Es gibt noch keinen Körper.');
  if (!f.edges?.length) throw Error('Mindestens eine Kante wählen.');
  const all = st.shape.edges, sel = f.edges.map(r => all[find(topo(st).edges, r, 'Eine Kante')]);
  let r; try { r = st.shape[fn](e => sel.some(x => x.isSame(e)) ? val : null); } catch { r = null; }
  if (!r || !(vol(r) > 1e-9)) throw Error((fn === 'fillet' ? 'Verrundung' : 'Fase') + ' nicht möglich. Kleineren Wert oder andere Kanten wählen.');
  st.shape = r;
}

/** Bohrungsprofil: Durchmesser d, Tiefe h, optional Senkung. */
function holeTool(f, at, h) {
  const r = pos(f.d, 'Der Durchmesser') / 2, tip = f.end === 'through' ? 0 : r * Math.tan(31 * Math.PI / 180), up = -.01, p = R.draw([0, up]);
  if (f.kind === 'cbore') { const q = f.d2 / 2; if (!(q > r)) throw Error('Der Senkdurchmesser muss größer als die Bohrung sein.'); p.lineTo([q, up]).lineTo([q, pos(f.h2, 'Die Senktiefe')]).lineTo([r, f.h2]); }
  else if (f.kind === 'csk') { const q = f.d2 / 2; if (!(q > r)) throw Error('Der Senkdurchmesser muss größer als die Bohrung sein.'); p.lineTo([q, up]).lineTo([q, 0]).lineTo([r, q - r]); }
  else p.lineTo([r, up]);
  p.lineTo([r, h]); if (tip) p.lineTo([0, h + tip]); else p.lineTo([0, h]);
  // Lokale y-Achse zeigt ins Material: n_lokal = y, x = x -> y_lokal = y × x = -n
  return at.map(({ o, x, y, n }) => p1(p).sketchOnPlane(new R.Plane(o, x, y)).revolve(n.map(k => -k), { origin: o }));
}
const p1 = pen => pen._d ||= pen.close();

const OPS = {
  sketch(st, f) { const fr = getFrame(st, f.plane); st.sk[f.id] = { f: fr, sk: f.sk }; st.frames[f.id] = fr; },
  plane(st, f) { const b = getFrame(st, f.base), k = f.flip ? -1 : 1; st.frames[f.id] = { ...b, o: V.add(b.o, b.n, k * f.off) }; },
  extrude(st, f) {
    const { f: fr, sk } = getSketch(st, f.sketch), dir = f.flip ? -1 : 1, big = diag(st), cut = f.op !== 'add';
    let h = 0, d;
    if (f.end === 'through') { d = big * dir; if (!cut) throw Error('„Durch alles“ gibt es nur beim Schnitt.'); }
    else if (f.end === 'both') { h = -big; d = 2 * big; }
    else if (f.end === 'face') {
      if (!f.toFace) throw Error('Die Zielfläche wählen.'); const g = topo(st).faces[find(topo(st).faces, f.toFace, 'Die Zielfläche')];
      if (g.type !== 'PLANE' || Math.abs(V.dot(g.n, fr.n)) < .9999) throw Error('Die Zielfläche muss eben und parallel zur Skizze sein.');
      d = V.dot(V.add(g.c, fr.o, -1), fr.n); if (Math.abs(d) < 1e-6) throw Error('Die Zielfläche liegt in der Skizzenebene.');
    } else { d = pos(f.depth, 'Die Tiefe') * dir; if (f.end === 'mid') h = -d / 2; }
    const dr = f.thin ? thinDrawing(sk, f.tw) : drawing(sk); let s = dr.sketchOnPlane(plane(fr, h)).extrude(d);
    if (f.ta) {
      const side = s.faces.filter(q => Math.abs(V.dot(V.norm(tup(q.normalAt())), fr.n)) < 1e-3);
      try { s = s.draft(f.ta * Math.sign(d), q => q.when(({ element }) => side.some(x => x.isSame(element))), plane(fr)); } catch { s = null; }
      if (!s || !(vol(s) > 1e-9)) throw Error('Formschräge nicht möglich. Kleineren Winkel wählen.');
    }
    return [{ op: f.op, s }];
  },
  revolve(st, f) {
    const { f: fr, sk } = getSketch(st, f.sketch), P = sk.pts;
    let a = [0, 0], b = f.axis === 'x' ? [1, 0] : [0, 1];
    const cl = Object.values(sk.ents).filter(e => e.t === 'line' && e.c);
    if (f.axis === 'line') { if (!cl.length) throw Error('Die Skizze enthält keine Mittellinie als Drehachse.'); a = P[cl[0].a]; b = P[cl[0].b]; }
    const d = [b[0] - a[0], b[1] - a[1]], side = profile(sk).flatMap(l => l.pts).map(p => d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0]));
    if (Math.min(...side) < -1e-6 && Math.max(...side) > 1e-6) throw Error('Das Profil schneidet die Drehachse.');
    const o = to3(fr, a), ang = f.angle >= 360 ? 360 : pos(f.angle, 'Der Winkel');
    return [{ op: f.op, s: drawing(sk).sketchOnPlane(plane(fr)).revolve(V.norm(V.add(to3(fr, b), o, -1)).map(x => f.flip ? -x : x), { origin: o, angle: ang }) }];
  },
  loft(st, f) {
    if (!(f.sketches?.length > 1)) throw Error('Mindestens zwei Profilskizzen wählen.');
    const ws = f.sketches.map(id => { const s = getSketch(st, id), p = profile(s.sk); if (p.length > 1) throw Error('Jede Profilskizze darf nur eine Kontur enthalten.'); return wire3(s.f, p[0]); });
    return [{ op: f.op, s: R.loft(ws, { ruled: !!f.ruled }) }];
  },
  sweep(st, f) {
    const a = getSketch(st, f.sketch), b = getSketch(st, f.path), p = profile(a.sk);
    const mk = l => R.genericSweep(wire3(a.f, l), wire3(b.f, path(b.sk)), { transitionMode: 'round' });
    let s = mk(p[0]); for (const l of p.slice(1)) { if (!l.depth) throw Error('Das Profil darf nur eine Außenkontur haben.'); s = s.cut(mk(l)); }
    return [{ op: f.op, s }];
  },
  hole(st, f) {
    const { f: fr, sk } = getSketch(st, f.sketch), E = Object.values(sk.ents);
    let c = E.filter(e => e.t === 'point').map(e => e.a); if (!c.length) c = E.filter(e => e.t === 'circle').map(e => e.o);
    if (!c.length) throw Error('Die Skizze braucht Punkte (oder Kreise) als Bohrungsmitten.');
    if (!st.shape) throw Error('Es gibt noch keinen Körper.');
    const n = f.flip ? fr.n.map(x => -x) : fr.n, h = f.end === 'through' ? diag(st) : pos(f.depth, 'Die Tiefe');
    const at = c.map(p => ({ o: to3(fr, sk.pts[p]), x: f.flip ? fr.x.map(k => -k) : fr.x, y: fr.y, n }));
    return holeTool(f, at, h).map(s => ({ op: 'cut', s }));
  },
  fillet(st, f) { modEdges(st, f, pos(f.r, 'Der Radius'), 'fillet'); },
  chamfer(st, f) { modEdges(st, f, pos(f.r, 'Der Abstand'), 'chamfer'); },
  shell(st, f) {
    if (!st.shape) throw Error('Es gibt noch keinen Körper.');
    if (!f.faces?.length) throw Error('Mindestens eine offene Fläche wählen.');
    const all = st.shape.faces, sel = f.faces.map(r => all[find(topo(st).faces, r, 'Eine Fläche')]), v0 = vol(st.shape);
    let r; try { r = st.shape.shell(pos(f.t, 'Die Wandstärke'), q => q.when(({ element }) => sel.some(x => x.isSame(element)))); } catch { r = null; }
    if (!r || !(vol(r) > 1e-9) || Math.abs(vol(r) - v0) < 1e-6) throw Error('Wandung nicht möglich. Kleinere Wandstärke wählen.');
    st.shape = r;
  },
  gear(st, f) { return [{ op: f.op || 'add', s: X.gear(getFrame(st, f.plane), f) }]; },
  thread(st, f) { if (!st.shape) throw Error('Es gibt noch keinen Körper.'); if (!f.face) throw Error('Eine Zylinderfläche wählen: Bolzen oder Bohrung.'); const i = find(topo(st).faces, f.face, 'Die Zylinderfläche'), s = X.thread(st.shape, st.shape.faces[i], topo(st).faces[i], f); st.thr = true; return [{ op: 'cut', s }]; },
  sheet(st, f) { const { f: fr, sk } = getSketch(st, f.sketch); pos(f.t, 'Die Blechdicke'); pos(f.r, 'Der Biegeradius'); if (!(f.k >= 0 && f.k <= 1)) throw Error('Der K-Faktor liegt zwischen 0 und 1.'); st.sheet = { t: f.t, r: f.r, k: f.k }; return [{ op: 'add', s: drawing(sk).sketchOnPlane(plane(fr)).extrude(f.flip ? -f.t : f.t) }]; },
  flange(st, f) { if (!st.sheet) throw Error('Zuerst ein Grundblech anlegen.'); if (!f.edges?.length) throw Error('Mindestens eine Blechkante wählen.'); const all = st.shape.edges; return f.edges.map(r => ({ op: 'add', s: X.flange(st.shape, all[find(topo(st).edges, r, 'Eine Kante')], f, st.sheet) })); },
  frame(st, f) {
    if (!f.sketches?.length) throw Error('Mindestens eine Skizze mit Linien wählen.');
    const L = f.sketches.flatMap(id => { const { f: fr, sk } = getSketch(st, id); return Object.values(sk.ents).filter(e => e.t === 'line' && !e.c).map(e => ({ a: to3(fr, sk.pts[e.a]), b: to3(fr, sk.pts[e.b]), n: fr.n })); }), r = X.frame(L, f); st.cut = [...(st.cut || []), ...r.cuts]; return r.solids.map(s => ({ op: 'add', s }));
  },
  draft(st, f) {
    if (!st.shape) throw Error('Es gibt noch keinen Körper.'); if (!f.faces?.length) throw Error('Mindestens eine Fläche wählen.');
    const p = getFrame(st, f.plane), all = st.shape.faces, sel = f.faces.map(r => all[find(topo(st).faces, r, 'Eine Fläche')]); let r;
    try { r = st.shape.draft((f.flip ? -1 : 1) * pos(f.angle, 'Der Winkel'), q => q.when(({ element }) => sel.some(x => x.isSame(element))), plane(p)); } catch { r = null; }
    if (!r || !(vol(r) > 1e-9)) throw Error('Formschräge nicht möglich. Kleineren Winkel oder andere Flächen wählen.'); st.shape = r;
  },
  scale(st, f) { if (!st.shape) throw Error('Es gibt noch keinen Körper.'); st.shape = st.shape.clone().scale(pos(f.k, 'Der Faktor'), [0, 0, 0]); },
  text(st, f) {
    const fr = getFrame(st, f.plane), t = String(f.text || '').trim(); if (!t) throw Error('Einen Text eingeben.');
    let d = R.drawText(t, { fontSize: pos(f.size, 'Die Schrifthöhe') / .727 }); const [a, b] = d.boundingBox.bounds; d = d.translate(-(a[0] + b[0]) / 2, -(a[1] + b[1]) / 2).rotate(f.rot || 0, [0, 0]).translate(f.px || 0, f.py || 0);
    const h = pos(f.depth, 'Die Tiefe'), cut = f.op === 'cut', s = d.sketchOnPlane(plane(fr, cut ? .01 : -.01)).extrude(cut ? -h - .01 : h + .01); return [{ op: f.op, s }];
  },
  lpattern(st, f) {
    const t = pickedTools(st, f.feats), a = getAxis(st, f.dir), k = f.flip ? -1 : 1, out = [], n2 = f.two ? f.n2 : 1, b = f.two ? getAxis(st, f.dir2) : a;
    for (let i = 0; i < f.n; i++) for (let j = 0; j < n2; j++) if (i || j) for (const x of t)
      out.push({ op: x.op, s: x.s.clone().translate(V.add(a.d.map(q => q * k * i * f.gap), b.d, (f.flip2 ? -1 : 1) * j * (f.gap2 || 0))) });
    return out;
  },
  cpattern(st, f) {
    const t = pickedTools(st, f.feats), a = getAxis(st, f.axis), full = f.angle >= 360, out = [];
    for (let i = 1; i < f.n; i++) for (const x of t) out.push({ op: x.op, s: x.s.clone().rotate(i * f.angle / (full ? f.n : f.n - 1), a.o, a.d) });
    return out;
  },
  mirror(st, f) {
    const p = getFrame(st, f.plane);
    if (f.body) { if (!st.shape) throw Error('Es gibt noch keinen Körper.'); return [{ op: 'add', s: st.shape.clone().mirror(plane(p)) }]; }
    return pickedTools(st, f.feats).map(x => ({ op: x.op, s: x.s.clone().mirror(plane(p)) }));
  },
  async import(st, f) {
    const b = new Blob([f.data]); let s;
    try { s = await (f.fmt === 'stl' ? R.importSTL(b) : R.importSTEP(b)); } catch { throw Error('Die Datei konnte nicht gelesen werden.'); }
    return [{ op: 'add', s }];
  },
};

function meshOf(shape, q = 1, thr) {
  const [a, b] = shape.boundingBox.bounds, tol = Math.max(.005, Math.min(.3, dist(a, b) / 1500)) * q;
  const m = shape.mesh({ tolerance: thr ? Math.max(tol, .06) : tol, angularTolerance: thr ? .6 : .2 * q }), e = shape.meshEdges({ tolerance: thr ? Math.max(tol, .03) : tol, angularTolerance: (thr ? .3 : .15) * q });
  return {
    pos: new Float32Array(m.vertices), nor: new Float32Array(m.normals), idx: new Uint32Array(m.triangles), faces: m.faceGroups.map(g => [g.start, g.count]),
    lines: new Float32Array(e.lines), edges: e.edgeGroups.map(g => [g.start, g.count]),
  };
}
function props(shape) {
  const p = R.measureShapeVolumeProperties(shape), [a, b] = shape.boundingBox.bounds;
  return { vol: p.volume, com: tup(p.centerOfMass), area: R.measureArea(shape), min: a, max: b, solids: [...R.iterTopo(shape.wrapped, 'solid')].length };
}

let cache = [], last = null;
export async function init(loadOC, wasm, font) { R.setOC(await loadOC(wasm ? { wasmBinary: wasm } : {})); if (font) await R.loadFont(font, 'default', true); }
const blank = () => ({ key: '', shape: null, sk: {}, frames: {}, tools: {}, errors: {} });

async function step(prev, f) {
  const st = { ...prev, sk: { ...prev.sk }, frames: { ...prev.frames }, tools: { ...prev.tools }, errors: { ...prev.errors }, topo: prev.topo, msh: prev.msh, prp: prev.prp, made: null };
  if (f.off_) return st;
  const before = st.shape;
  try { const t = await OPS[f.type](st, f); if (t) { st.made = t; apply(st, t); st.tools[f.id] = t; } }
  catch (e) { st.shape = before; st.errors[f.id] = typeof e === 'object' && e?.message && !/wasm|function|undefined/i.test(e.message) ? e.message : 'Dieses Feature lässt sich mit den aktuellen Werten nicht berechnen.'; }
  if (st.shape !== before) { st.topo = null; st.msh = null; st.prp = null; }
  return st;
}
/** Features neu aufbauen; unveränderte Anfangsstücke kommen aus dem Cache. */
export async function build({ features, preview }) {
  let st = blank(), i = 0;
  for (; i < features.length; i++) {
    const { name, hidden, ...f } = features[i], key = JSON.stringify(f);
    if (cache[i]?.key === key) { st = cache[i]; continue; }
    cache.length = i; st = await step(st, f); st.key = key; cache.push(st);
  }
  last = st;
  const out = { frames: st.frames, errors: st.errors, toolIds: Object.keys(st.tools) };
  if (st.cut) out.cut = st.cut; if (st.sheet) out.sheet = st.sheet;
  if (st.shape) { out.mesh = st.msh ||= meshOf(st.shape, 1, st.thr); out.topo = topo(st); out.props = st.prp ||= props(st.shape); }
  if (preview) {
    const p = await step(st, preview), err = p.errors[preview.id];
    out.preview = { error: err || null, frame: p.frames[preview.id] };
    if (p.sheet) out.preview.sheet = p.sheet;
    if (p.made && preview.type !== 'import') { try { out.preview.kind = 'tool'; out.preview.op = p.made[0]?.op; out.preview.mesh = p.made.length ? meshOf(p.made.length > 1 ? R.makeCompound(p.made.map(t => t.s)) : p.made[0].s, 1.5, p.thr) : null; } catch { /* nur Vorschau */ } }
    else if (!err && p.shape && p.shape !== st.shape) { out.preview.kind = 'result'; out.preview.mesh = meshOf(p.shape, 1, p.thr); }
  }
  return out;
}
/* ---- Baugruppen ---- */
const lib = {}, moved = (sh, { t, q }) => { const a = 2 * Math.atan2(Math.hypot(q[0], q[1], q[2]), q[3]); let s = sh.clone(); if (a > 1e-9) s = s.rotate(a * 180 / Math.PI, [0, 0, 0], V.norm(q.slice(0, 3))); return s.translate(t); };
/** Teile einer Baugruppe berechnen; nur geänderte Teile werden neu gebaut und zurückgegeben. */
export async function asmParts({ parts, have }) {
  const out = {};
  for (const pid in parts) {
    const key = JSON.stringify(parts[pid]);
    if (lib[pid]?.key !== key) { const r = await build({ features: parts[pid] }); lib[pid] = { key, shape: last.shape, thr: last.thr, r: { mesh: r.mesh, topo: r.topo, props: r.props, errors: r.errors, cut: r.cut } }; }
    else if (have.includes(pid)) continue;
    out[pid] = lib[pid].r;
  }
  return out;
}
/** Aktuelle Lage der Komponenten als Modell für Export, Zeichnung und Messen setzen. */
function placed(comps) { const L = comps.filter(c => lib[c.pid]?.shape).map(c => ({ ...c, s: moved(lib[c.pid].shape, c) })); if (!L.length) throw Error('Die Baugruppe ist leer.'); return L; }
const setAsm = comps => { if (!comps) return null; const L = placed(comps); last = { thr: comps.some(c => lib[c.pid]?.thr), shape: L.length > 1 ? R.makeCompound(L.map(c => c.s.clone())) : L[0].s.clone() }; return L; };
export function interference({ comps }) {
  const L = placed(comps), B = L.map(c => c.s.boundingBox.bounds), out = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    if ([0, 1, 2].some(k => B[i][0][k] > B[j][1][k] - 1e-6 || B[j][0][k] > B[i][1][k] - 1e-6)) continue;
    let v = 0; try { v = vol(L[i].s.intersect(L[j].s)); } catch { v = 0; } if (v > 1e-3) out.push({ a: L[i].id, b: L[j].id, vol: v });
  }
  return out;
}
export function measure({ a, b }) {
  const g = r => { const s = r.at ? moved(lib[r.at.pid].shape, r.at) : last?.shape; return (r.k === 'face' ? s.faces : s.edges)[r.i]; };
  return R.measureDistanceBetween(g(a), g(b));
}
export async function exportAs({ fmt, zup, q = 1, name, comps }) {
  const L = setAsm(comps);
  if (!last?.shape) throw Error('Es gibt noch keinen Körper zum Exportieren.');
  if (L && fmt === 'step') { const b = R.exportSTEP(L.map(c => ({ shape: zup ? c.s.rotate(90, [0, 0, 0], [1, 0, 0]) : c.s, name: c.name, color: c.color })), { unit: 'MM', modelUnit: 'MM' }); return new Uint8Array(await b.arrayBuffer()); }
  let s = last.shape.clone(); if (zup) s = s.rotate(90, [0, 0, 0], [1, 0, 0]);
  const blob = fmt === 'step' ? R.exportSTEP([{ shape: s, name: name || 'MaxWorks' }], { unit: 'MM', modelUnit: 'MM' }) : s.blobSTL({ tolerance: .05 * q, angularTolerance: (last.thr ? .5 : .2) * q, binary: true });
  return new Uint8Array(await blob.arrayBuffer());
}
/** Projektionen für die Zeichnungsableitung. */
export function project({ comps, sec } = {}) {
  setAsm(comps);
  if (!last?.shape) throw Error('Es gibt noch keinen Körper.');
  const S = last.shape, box = S.boundingBox.bounds;
  const cam = { front: [[0, 0, 1], [1, 0, 0]], top: [[0, 1, 0], [1, 0, 0]], left: [[-1, 0, 0], [0, 0, 1]], iso: [[1, .9, 1], [1, 0, -1]] };
  const lines = es => es.map(e => { const n = e.geomType === 'LINE' ? 1 : 24, p = []; for (let i = 0; i <= n; i++) p.push(tup(e.pointAt(i / n)).slice(0, 2)); return p; });
  const out = {}; let cutv = null;
  for (const k in cam) { const r = R.makeProjectedEdges(S, new R.ProjectionCamera([0, 0, 0], cam[k][0], cam[k][1]), k !== 'iso'); out[k] = { vis: lines(r.visible), hid: lines(r.hidden || []) }; }
  if (sec) {
    const fr = STD[sec.v], sg = sec.v === 'YZ' ? -1 : 1, B = 4 * (dist(...box) + V.len(box[0]) + V.len(box[1]) + 10), k = { XY: 'front', XZ: 'top', YZ: 'left' }[sec.v]; let c;
    try { c = S.clone().cut(R.drawRectangle(B, B).sketchOnPlane(plane(fr, sec.off)).extrude(sg * B)); if (!(vol(c) > 1e-9)) c = null; } catch { c = null; } if (!c) throw Error('Der Schnitt liegt außerhalb des Teils.');
    const uv = { XY: p => [p[0], p[1]], XZ: p => [p[0], -p[2]], YZ: p => [p[2], p[1]] }[sec.v], r = R.makeProjectedEdges(c, new R.ProjectionCamera([0, 0, 0], cam[k][0], cam[k][1]), false), hat = [];
    for (const q of c.faces) { if (q.geomType !== 'PLANE' || Math.abs(V.dot(V.norm(tup(q.normalAt())), fr.n)) < .9999 || Math.abs(V.dot(tup(q.center), fr.n) - sec.off) > 1e-4) continue; const L = []; for (const e of q.edges) { const n = e.geomType === 'LINE' ? 1 : 32, p = []; for (let i = 0; i <= n; i++) p.push(uv(tup(e.pointAt(i / n)))); L.push(p); } hat.push(L); }
    cutv = { vis: lines(r.visible), hid: [], hat, off: sec.off };
  }
  return { views: out, box, sec: cutv };
}
/** Kontur einer Fläche und Blechabwicklung, beide 1:1 in 2D. */
export const faceOutline = ({ i }) => X.outline(last.shape.faces[i]);
export const unfold = () => { if (!last?.shape) throw Error('Es gibt noch keinen Körper.'); return X.unfold(last.shape, last.sheet); };
export const API = { build, asmParts, interference, faceOutline, unfold, printCheck, fem, measure, exportAs, project };
