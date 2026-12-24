// Baugruppen: Verknüpfungs-Solver und Zusammenführen der Teile zu einem Anzeigemodell.
// Baugruppe = {kind:'asm', parts:{pid:teil}, comps:[{id,pid,name,t,q,fixed,hidden}], mates:[{id,t,a,b,v,al}]}
import { V, dist, qmul, qrot, qvec, qnorm, qbetween, find } from './topo.js';
import { minNorm, jacobian, reduce } from './sketch.js';
export const MATES = { coin: 'Deckungsgleich', conc: 'Konzentrisch', dist: 'Abstand', par: 'Parallel', perp: 'Senkrecht', ang: 'Winkel', tan: 'Tangential' };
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
export function allowed(a, b) { return a.plane && b.plane ? ['coin', 'dist', 'par', 'perp', 'ang'] : a.plane || b.plane ? ['coin', 'dist', 'par', 'perp', 'ang', ...((a.r || b.r) ? ['tan'] : [])] : ['conc', 'dist', 'par', 'perp', 'ang']; }
function residuals(doc, parts) {
  const C = Object.fromEntries(doc.comps.map(c => [c.id, c])), R = [], S = 30;
  for (const m of doc.mates) {
    if (m.off) continue; const a = C[m.a.c], b = C[m.b.c]; if (!a || !b) continue;
    let A = geom(parts[a.pid].topo, m.a), B = geom(parts[b.pid].topo, m.b), x = a, y = b; if (!A.plane && B.plane) { [A, B] = [B, A]; [x, y] = [b, a]; }
    const dA = () => wdir(x, A.d), dB = () => wdir(y, B.d), off = () => V.add(wpt(y, B.p), wpt(x, A.p), -1), al = m.al || 1;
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
const grounded = c => c.fixed;
function vars(doc, hold) {
  const L = [], W = []; for (const c of doc.comps) { c.w = [0, 0, 0]; if (grounded(c)) continue; for (let i = 0; i < 3; i++) { L.push([c.t, i]); W.push(c.id === hold ? 1e-3 : 1); } for (let i = 0; i < 3; i++) { L.push([c.w, i]); W.push(2e-3); } }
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
export function dofAsm(doc, parts) { try { const R = residuals(doc, parts), [L] = vars(doc), r = R.length ? reduce(jacobian(R, L), L.length, 1e-4).length : 0; doc.comps.forEach(c => delete c.w); return L.length - r; } catch { doc.comps.forEach(c => delete c.w); return null; } }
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
    m.faces.forEach(([s, n]) => faces.push([s + ix, n])); m.edges.forEach(([s, n]) => edges.push([s + ln / 3, n])); cols.push([v0, m.pos.length / 3, P.color]);
    const g = (l, i) => { const o = { ...l, i, cid: c0.id, loc: l }; for (const k of ['a', 'b', 'c', 'o']) if (l[k]) o[k] = wpt(c, l[k]); for (const k of ['n', 'd']) if (l[k]) o[k] = wdir(c, l[k]); return o; };
    P.topo.faces.forEach(l => tF.push(g(l, tF.length))); P.topo.edges.forEach(l => tE.push(g(l, tE.length)));
    const w = P.props.vol * dens(c0.pid); vol += P.props.vol; area += P.props.area; mass += w; com = V.add(com, wpt(c, P.props.com), w); solids += P.props.solids; v += m.pos.length; ix += m.idx.length; ln += m.lines.length;
  }
  return { ...out, mesh: { pos, nor, idx, lines, faces, edges, cols }, topo: { faces: tF, edges: tE }, props: { min, max, vol, area, mass: mass / 1000, com: com.map(x => x / mass), solids } };
}
export const refOf = (parts, doc, t, k) => ({ c: t.cid, k, ref: { ...t.loc, count: parts[doc.comps.find(c => c.id === t.cid).pid].topo[k + 's'].length } });
export const near = dist;
