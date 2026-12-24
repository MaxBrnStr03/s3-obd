// Baugruppen: Verknüpfungs-Solver und Zusammenführen der Teile zu einem Anzeigemodell.
// Baugruppe = {kind:'asm', parts:{pid:teil}, comps:[{id,pid,name,t,q,fixed,hidden}], mates:[{id,t,a,b,v,al}]}
import { V, dist, qmul, qrot, qvec, qnorm, qbetween, find } from './topo.js';
import { minNorm, jacobian, reduce } from './sketch.js';
export const MATES = { coin: 'Deckungsgleich', conc: 'Konzentrisch', dist: 'Abstand', par: 'Parallel', perp: 'Senkrecht', ang: 'Winkel', tan: 'Tangential', gear: 'Zahnrad' };
const wpt = (c, p) => V.add(qrot(c.w ? qmul(qvec(c.w), c.q) : c.q, p), c.t), wdir = (c, d) => qrot(c.w ? qmul(qvec(c.w), c.q) : c.q, d);

/** Geometrie einer Referenz in Teilkoordinaten: Ebene {n} oder Achse {d}. */
export function geom(topo, r) {
  const L = topo[r.k + 's'], g = L[find(L, r.ref, r.k === 'face' ? 'Eine verknüpfte Fläche' : 'Eine verknüpfte Kante')];
  if (g.type === 'PLANE') return { plane: true, p: g.c, d: g.n };
  if (g.ax) return { p: g.ax.o, d: g.ax.d, r: g.ax.r };
  if (g.type === 'CIRCLE') return { p: g.o, d: g.n, r: g.r };
  if (g.type === 'LINE') return { p: g.a, d: g.d };
  throw Error('Für Verknüpfungen ebene Flächen, Zylinder oder Kanten wählen.');
}
export function allowed(a, b) { return a.plane && b.plane ? ['coin', 'dist', 'par', 'perp', 'ang'] : a.plane || b.plane ? ['coin', 'dist', 'par', 'perp', 'ang', ...((a.r || b.r) ? ['tan'] : [])] : ['conc', 'dist', 'par', 'perp', 'ang', 'gear']; }
function residuals(doc, parts) {
  const C = Object.fromEntries(doc.comps.map(c => [c.id, c])), R = [], S = 30;
  for (const m of doc.mates) {
    if (m.off || m.t === 'gear') continue; const a = C[m.a.c], b = C[m.b.c]; if (!a || !b) continue;
    let A = geom(parts[a.pid].topo, m.a), B = geom(parts[b.pid].topo, m.b), x = a, y = b; if (!A.plane && B.plane) { [A, B] = [B, A]; [x, y] = [b, a]; }
    const dA = () => wdir(x, A.d), dB = () => wdir(y, B.d), off = () => V.add(wpt(y, B.p), wpt(x, A.p), -1), al = m.al || (V.dot(dA(), dB()) < 0 ? -1 : 1);
    const vec = f => { for (let i = 0; i < 3; i++) R.push(() => f()[i]); };
    const parallel = () => vec(() => V.add(dB(), dA(), -al).map(q => q * S)), inPlane = () => R.push(() => S * V.dot(dA(), dB()));
    const pp = A.plane && B.plane, pa = A.plane && !B.plane;
    if (m.t === 'par') pa ? inPlane() : parallel();
    else if (m.t === 'perp') pa ? vec(() => V.add(dB(), dA(), -al).map(q => q * S)) : inPlane();
    else if (m.t === 'ang') R.push(() => S * (V.dot(dA(), dB()) - (pa ? Math.sin(m.v * Math.PI / 180) : Math.cos(m.v * Math.PI / 180))));
    else if (m.t === 'conc' || (m.t === 'coin' && !A.plane)) { parallel(); vec(() => V.cross(off(), dA())); }
    else if (m.t === 'coin') { pp ? parallel() : inPlane(); R.push(() => V.dot(off(), dA())); }
    else if (m.t === 'dist') { if (pa) inPlane(); else parallel(); R.push(A.plane ? () => V.dot(off(), dA()) - (m.sg || 1) * m.v : () => V.len(V.cross(off(), dA())) - m.v); }
    else if (m.t === 'tan') { inPlane(); R.push(() => Math.abs(V.dot(off(), dA())) - B.r); }
  }
  return R;
}
const held = (h, id) => h instanceof Set ? h.has(id) : h === id;
const grounded = c => c.fixed;
function vars(doc, hold) {
  const L = [], W = []; for (const c of doc.comps) { c.w = [0, 0, 0]; if (grounded(c)) continue; for (let i = 0; i < 3; i++) { L.push([c.t, i]); W.push(held(hold, c.id) ? 1e-3 : 1); } for (let i = 0; i < 3; i++) { L.push([c.w, i]); W.push(hold instanceof Set && hold.has(c.id) ? 1e-6 : 2e-3); } }
  return [L, W];
}
const fold = doc => { for (const c of doc.comps) { if (c.w && V.len(c.w)) c.q = qnorm(qmul(qvec(c.w), c.q)); delete c.w; } };
export function solveAsm(doc, parts, hold) {
  const back = doc.comps.map(c => [c.t.slice(), c.q.slice()]), n = doc.comps.length; let R; try { R = residuals(doc, parts); } catch (e) { doc.comps.forEach(c => delete c.w); return e.message; }
  if (!R.length) return null;
  for (let k = 0; k < 4; k++) {
    if (k) doc.comps.forEach((c, i) => { c.t = back[i][0].slice(); c.q = back[i][1].slice(); if (!grounded(c)) c.q = qnorm(qmul(qvec([.05 * k * Math.sin(i + 1), .07 * k * Math.cos(2 * i + k), .06 * k]), c.q)); });
    const [L, W] = vars(doc, hold), ok = minNorm(residuals(doc, parts), L, W, 40) < 1e-4; fold(doc); if (ok) return null; if (hold) break;
  }
  doc.comps.forEach((c, i) => { [c.t, c.q] = back[i]; }); void n; return 'Diese Verknüpfungen widersprechen sich.';
}
export function dofAsm(doc, parts) { try { const R = residuals(doc, parts), [L] = vars(doc), r = R.length ? reduce(jacobian(R, L), L.length, 1e-4).length : 0; doc.comps.forEach(c => delete c.w); return Math.max(0, L.length - r - doc.mates.filter(m => m.t === 'gear' && !m.off).length); } catch { doc.comps.forEach(c => delete c.w); return null; } }
const sameOf = (x, m) => [m.a.c, m.b.c].includes(x.a.c) && [m.a.c, m.b.c].includes(x.b.c);
/** Verknüpfung m setzen. Passt die Ausrichtung nicht, zuerst Achsen desselben Paars umdrehen, dann m selbst. */
export function tryMate(doc, parts, m) {
  const free = m.al == null, pose = doc.comps.map(c => [c.t.slice(), c.q.slice()]), reset = () => doc.comps.forEach((c, i) => { c.t = pose[i][0].slice(); c.q = pose[i][1].slice(); });
  const run = () => { reset(); prepare(doc, parts, m); return solveAsm(doc, parts); }; let err = run(); if (!err) return null;
  const conc = doc.mates.filter(x => x !== m && x.t === 'conc' && sameOf(x, m));
  if (conc.length) { conc.forEach(x => { x.al = -(x.al || 1); }); if (!run()) return null; conc.forEach(x => { x.al = -x.al; }); }
  if (free) { m.al = -m.al; delete m.sg; if (!run()) return null; m.al = -m.al; delete m.sg; }
  err = run(); return err;
}
/** Neue Verknüpfung vorbereiten: Ausrichtung wählen und loses Teil passend vordrehen. */
export function prepare(doc, parts, m, flip) {
  const C = id => doc.comps.find(c => c.id === id), a = C(m.a.c), b = C(m.b.c), A = geom(parts[a.pid].topo, m.a), B = geom(parts[b.pid].topo, m.b), dA = wdir(a, A.d), dB = wdir(b, B.d), pp = A.plane && B.plane, mixed = A.plane !== B.plane;
  if (m.al == null) m.al = pp && m.t === 'coin' ? -1 : V.dot(dA, dB) < 0 ? -1 : 1; if (flip) m.al = -m.al;
  const loose = c => !c.fixed && !doc.mates.some(x => x !== m && !x.off && (x.a.c === c.id || x.b.c === c.id) && !(sameOf(x, m))), mv = loose(b) ? b : loose(a) ? a : null;
  if (mv && !mixed && ['coin', 'conc', 'dist', 'par'].includes(m.t)) {
    const [from, to, g] = mv === b ? [dB, dA.map(x => x * m.al), B] : [dA, dB.map(x => x * m.al), A], p = wpt(mv, g.p); mv.q = qnorm(qmul(qbetween(from, to), mv.q)); mv.t = V.add(mv.t, V.add(p, wpt(mv, g.p), -1));
  }
  if (m.t === 'dist' && m.sg == null) m.sg = V.dot(V.add(wpt(b, B.p), wpt(a, A.p), -1), A.plane || !B.plane ? dA : dB) < 0 ? -1 : 1;
}
/** Alle sichtbaren Komponenten zu einem Netz mit gemeinsamer Topologie verbinden. */
export function merge(doc, parts, dens, explode = 0) {
  const L = doc.comps.filter(c => !c.hidden && parts[c.pid]?.mesh), out = { frames: {}, errors: {}, toolIds: [], place: {} }; if (!L.length) return out;
  const N = k => L.reduce((s, c) => s + parts[c.pid].mesh[k].length, 0), pos = new Float32Array(N('pos')), nor = new Float32Array(pos.length), idx = new Uint32Array(N('idx')), lines = new Float32Array(N('lines')), faces = [], edges = [], cols = [], tF = [], tE = [];
  const mid = c => { const p = parts[c.pid].props; return wpt(c, V.add(p.min, p.max).map(x => x / 2)); }, ctr = L.map(mid).reduce((a, b) => V.add(a, b)).map(x => x / L.length);
  let v = 0, ix = 0, ln = 0, vol = 0, area = 0, mass = 0, com = [0, 0, 0], solids = 0; const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const c0 of L) {
    const P = parts[c0.pid], m = P.mesh, c = explode ? { ...c0, t: V.add(c0.t, V.add(mid(c0), ctr, -1), explode) } : c0, v0 = v / 3; out.place[c0.id] = { t: c.t, q: c.q };
    // Drehmatrix einmal berechnen
    const X = qrot(c.q, [1, 0, 0]), Y = qrot(c.q, [0, 1, 0]), Z = qrot(c.q, [0, 0, 1]), put = (src, dst, o, T) => { for (let i = 0; i < src.length; i += 3) for (let k = 0; k < 3; k++) dst[o + i + k] = X[k] * src[i] + Y[k] * src[i + 1] + Z[k] * src[i + 2] + T[k]; };
    put(m.pos, pos, v, c.t); put(m.nor, nor, v, [0, 0, 0]); put(m.lines, lines, ln, c.t);
    for (let i = v; i < v + m.pos.length; i += 3) for (let k = 0; k < 3; k++) { if (pos[i + k] < min[k]) min[k] = pos[i + k]; if (pos[i + k] > max[k]) max[k] = pos[i + k]; }
    for (let i = 0; i < m.idx.length; i++) idx[ix + i] = m.idx[i] + v0;
    m.faces.forEach(([s, n]) => faces.push([s + ix, n])); m.edges.forEach(([s, n]) => edges.push([s + ln / 3, n])); cols.push([v0, m.pos.length / 3, P.color, ix, m.idx.length, P.mat]);
    const g = (l, i) => { const o = { ...l, i, cid: c0.id, loc: l }; for (const k of ['a', 'b', 'c', 'o']) if (l[k]) o[k] = wpt(c, l[k]); for (const k of ['n', 'd']) if (l[k]) o[k] = wdir(c, l[k]); return o; };
    P.topo.faces.forEach(l => tF.push(g(l, tF.length))); P.topo.edges.forEach(l => tE.push(g(l, tE.length)));
    const w = P.props.vol * dens(c0.pid); vol += P.props.vol; area += P.props.area; mass += w; com = V.add(com, wpt(c, P.props.com), w); solids += P.props.solids; v += m.pos.length; ix += m.idx.length; ln += m.lines.length;
  }
  return { ...out, mesh: { pos, nor, idx, lines, faces, edges, cols }, topo: { faces: tF, edges: tE }, props: { min, max, vol, area, mass: mass / 1000, com: com.map(x => x / mass), solids } };
}
export const refOf = (parts, doc, t, k) => ({ c: t.cid, k, ref: { ...t.loc, count: parts[doc.comps.find(c => c.id === t.cid).pid].topo[k + 's'].length } });
export const near = dist;
/* ---------- Bewegung ---------- */
/** Drehachse einer Komponente aus ihren konzentrischen Verknüpfungen (Weltkoordinaten). */
export function axisOf(doc, parts, id) { const c = doc.comps.find(c => c.id === id), m = doc.mates.filter(m => !m.off && m.t === 'conc' && (m.a.c === id || m.b.c === id)).sort((a, b) => fixedEnd(doc, b, id) - fixedEnd(doc, a, id))[0]; if (!c || !m) return null; const g = geom(parts[c.pid].topo, m.a.c === id ? m.a : m.b); return { p: wpt(c, g.p), d: wdir(c, g.d) }; }
const fixedEnd = (doc, m, id) => doc.comps.find(c => c.id === (m.a.c === id ? m.b.c : m.a.c))?.fixed ? 1 : 0;
export const drivers = (doc, parts) => doc.comps.filter(c => !c.fixed && !c.hidden && axisOf(doc, parts, c.id));
export function spin(c, ax, w) { const q = qvec(ax.d.map(x => x * w)); c.t = V.add(ax.p, qrot(q, V.add(c.t, ax.p, -1))); c.q = qnorm(qmul(q, c.q)); }
const refAxis = (doc, parts, r) => { const c = doc.comps.find(c => c.id === r.c), g = geom(parts[c.pid].topo, r); return { p: wpt(c, g.p), d: wdir(c, g.d) }; };
/** Antrieb um w (rad) drehen, Zahnräder mitnehmen, übrige Verknüpfungen lösen. */
export function drive(doc, parts, id, w) {
  const back = doc.comps.map(c => [c.t.slice(), c.q.slice()]), C = i => doc.comps.find(c => c.id === i), ax = axisOf(doc, parts, id); if (!ax) return 'Der Antrieb braucht eine konzentrische Verknüpfung.';
  const turn = new Map([[id, ax.d.map(x => x * w)]]), Q = [id], keyed = m => !m.off && (m.t === 'ang' || m.t === 'par'); let err = null; spin(C(id), ax, w);
  while (Q.length) {
    const i = Q.shift(), v = turn.get(i);
    for (const m of doc.mates) if (m.t === 'gear' && !m.off && (m.a.c === i || m.b.c === i)) {
      const me = m.a.c === i ? m.a : m.b, o = m.a.c === i ? m.b : m.a, A = refAxis(doc, parts, me), B = refAxis(doc, parts, o), k = (m.a.c === i ? m.v : 1 / m.v) * (m.in ? 1 : -1), s = V.dot(v, A.d) * k * (V.dot(A.d, B.d) < 0 ? -1 : 1); if (turn.has(o.c)) { if (Math.abs(V.dot(turn.get(o.c), B.d) - s) > 1e-9) err = 'Das Getriebe blockiert: Die Übersetzungen passen nicht zusammen.'; continue; } if (C(o.c).fixed) { err = 'Ein Zahnrad ist fixiert.'; continue; }
      turn.set(o.c, B.d.map(x => x * s)); spin(C(o.c), B, s); Q.push(o.c);
    }
    // Fest verbundene Teile (gleiche Achse und Winkel verknüpft) drehen mit
    for (const m of doc.mates) if (keyed(m) && (m.a.c === i || m.b.c === i)) { const o = m.a.c === i ? m.b.c : m.a.c, c = C(o), a2 = c && !c.fixed && !turn.has(o) && axisOf(doc, parts, o); if (a2 && V.len(V.cross(a2.d, V.norm(v))) < 1e-6 && V.len(V.cross(V.add(a2.p, axisOf(doc, parts, i).p, -1), a2.d)) < 1e-4) { turn.set(o, v); spin(c, { p: a2.p, d: V.norm(v) }, V.len(v)); Q.push(o); } }
  }
  if (!err) err = solveAsm(doc, parts, new Set(turn.keys())); if (err) doc.comps.forEach((c, i) => { [c.t, c.q] = back[i]; }); return err;
}
/** Zahnteilung ausrichten: Zahn von a steht in der Lücke von b. ga/gb: {z} mit Zahn 0 auf der lokalen Achse x. */
export function meshTeeth(doc, parts, m, ga, gb) {
  const a = doc.comps.find(c => c.id === m.a.c), b = doc.comps.find(c => c.id === m.b.c), A = refAxis(doc, parts, m.a), B = refAxis(doc, parts, m.b), w = A.d, L = V.add(B.p, A.p, -1), dir = V.norm(V.add(L, w, -V.dot(L, w))), T = 2 * Math.PI, ang = (from, to) => Math.atan2(V.dot(V.cross(from, to), w), V.dot(from, to));
  const ua = ang(wdir(a, ga.x), dir) * ga.z / T, ub = ang(wdir(b, gb.x), dir.map(x => -x)) * gb.z / T; let k = ub + ua - .5; k -= Math.round(k); const mv = b.fixed ? a : b, z = b.fixed ? ga.z : gb.z; if (!mv.fixed) spin(mv, { p: b.fixed ? A.p : B.p, d: w }, k * T / z);
}
