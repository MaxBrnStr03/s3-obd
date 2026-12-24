// Skizzen-Geometrie: Datenmodell, Zwangsbedingungs-Solver, Trimmen, Profilerkennung.
// Skizze = {pts:{id:[x,y]}, ents:{id:{t,...}}, cons:[{id,t,...}], n}
//   line {a,b}  arc {o,a,b} (gegen den Uhrzeigersinn a->b)  circle {o,r}  point {a};  c:true = Konstruktion
export const TAU = Math.PI * 2;
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const mod = a => ((a % TAU) + TAU) % TAU;
const wrap = a => mod(a + Math.PI) - Math.PI;
export const angOf = (o, p) => Math.atan2(p[1] - o[1], p[0] - o[0]);

export const newSketch = () => ({ pts: { O: [0, 0] }, ents: {}, cons: [], n: 1 });
export const addPt = (s, x, y) => { const id = 'p' + s.n++; s.pts[id] = [x, y]; return id; };
export const addEnt = (s, e) => { const id = 'e' + s.n++; s.ents[id] = e; return id; };
export const addCon = (s, c) => { c.id = 'c' + s.n++; s.cons.push(c); return c; };
export const isRound = e => e.t === 'circle' || e.t === 'arc';
export const ptsOf = e => e.t === 'spline' ? [...new Set([e.a, ...e.m, e.b])] : e.t === 'line' ? [e.a, e.b] : e.t === 'arc' ? [e.o, e.a, e.b] : e.t === 'circle' ? [e.o] : [e.a];
export const rOf = (s, e) => e.t === 'circle' ? e.r : dist(s.pts[e.o], s.pts[e.a]);
export const DIMS = ['dist', 'dx', 'dy', 'pl', 'ang', 'dia', 'rad'];
export const isDim = c => DIMS.includes(c.t);

export function cleanup(s) {
  const used = new Set(['O']);
  for (const e of Object.values(s.ents)) ptsOf(e).forEach(p => used.add(p));
  for (const p in s.pts) if (!used.has(p)) delete s.pts[p];
  s.cons = s.cons.filter(c => (c.p || []).every(p => s.pts[p]) && (c.e || []).every(e => s.ents[e]));
}
export function mergePts(s, keep, drop) {
  if (keep === drop) return;
  if (drop === 'O') [keep, drop] = [drop, keep];
  for (const e of Object.values(s.ents)) for (const k of ['a', 'b', 'o']) if (e[k] === drop) e[k] = keep;
  for (const e of Object.values(s.ents)) if (e.m) e.m = e.m.map(p => p === drop ? keep : p);
  for (const c of s.cons) if (c.p) c.p = c.p.map(p => p === drop ? keep : p);
  delete s.pts[drop];
  for (const id in s.ents) { const e = s.ents[id]; if (e.a && e.a === e.b && e.t !== 'spline') delete s.ents[id]; }
  s.cons = s.cons.filter(c => !(c.p && c.p.length > 1 && c.p[0] === c.p[1]));
  cleanup(s);
}

/* ---------- Solver ---------- */
function residuals(s) {
  const P = s.pts, E = s.ents, R = [];
  const L = id => { const e = E[id]; return [P[e.a], P[e.b]]; };
  const dir = id => { const [a, b] = L(id), l = dist(a, b) || 1e-9; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const pl = (p, id) => cross(dir(id), sub(p, L(id)[0]));
  for (const e of Object.values(E)) if (e.t === 'arc') R.push(() => dist(P[e.o], P[e.a]) - dist(P[e.o], P[e.b]));
  for (const c of s.cons) {
    const [p, q] = c.p || [], [e, f] = c.e || [];
    switch (c.t) {
      case 'H': R.push(e ? () => L(e)[0][1] - L(e)[1][1] : () => P[p][1] - P[q][1]); break;
      case 'V': R.push(e ? () => L(e)[0][0] - L(e)[1][0] : () => P[p][0] - P[q][0]); break;
      case 'par': R.push(() => 20 * cross(dir(e), dir(f))); break;
      case 'perp': R.push(() => 20 * dot(dir(e), dir(f))); break;
      case 'col': R.push(() => pl(L(f)[0], e), () => pl(L(f)[1], e)); break;
      case 'eq': R.push(E[e].t === 'line' ? () => dist(...L(e)) - dist(...L(f)) : () => rOf(s, E[e]) - rOf(s, E[f])); break;
      case 'tan': {
        // Gemeinsamer Endpunkt: Tangente ⟂ Radius (die Abstandsform hätte dort Ableitung 0).
        const sh = [E[e].a, E[e].b].find(k => k && E[e].t !== 'circle' && E[f].t === 'arc' && (k === E[f].a || k === E[f].b));
        const un = (a, b) => { const l = dist(a, b) || 1e-9; return [(a[0] - b[0]) / l, (a[1] - b[1]) / l]; };
        if (sh) R.push(E[e].t === 'line' ? () => 20 * dot(dir(e), un(P[sh], P[E[f].o])) : () => 20 * cross(un(P[sh], P[E[e].o]), un(P[sh], P[E[f].o])));
        else if (E[e].t === 'line') R.push(() => Math.abs(pl(P[E[f].o], e)) - rOf(s, E[f]));
        else R.push(() => { const d = dist(P[E[e].o], P[E[f].o]), a = rOf(s, E[e]), b = rOf(s, E[f]); return c.inn ? d - Math.abs(a - b) : d - a - b; });
        break;
      }
      case 'pol': R.push(() => pl(P[p], e)); break;
      case 'poc': R.push(() => dist(P[p], P[E[e].o]) - rOf(s, E[e])); break;
      case 'mid': R.push(() => P[p][0] - (L(e)[0][0] + L(e)[1][0]) / 2, () => P[p][1] - (L(e)[0][1] + L(e)[1][1]) / 2); break;
      case 'sym': R.push(() => pl(P[p], e) + pl(P[q], e), () => dot(dir(e), sub(P[p], P[q]))); break;
      case 'fix': R.push(() => P[p][0] - c.at[0], () => P[p][1] - c.at[1]); break;
      case 'dist': R.push(() => dist(P[p], P[q]) - c.v); break;
      case 'dx': R.push(() => (P[q][0] - P[p][0]) * c.s - c.v); break;
      case 'dy': R.push(() => (P[q][1] - P[p][1]) * c.s - c.v); break;
      case 'pl': R.push(() => pl(P[p], e) * c.s - c.v); break;
      case 'ang': R.push(() => 20 * wrap(angDim(s, c) - c.s * c.v * Math.PI / 180)); break;
      case 'dia': R.push(() => 2 * rOf(s, E[e]) - c.v); break;
      case 'rad': R.push(() => rOf(s, E[e]) - c.v); break;
    }
  }
  return R;
}
function angDim(s, c) {
  const a = c.e.map((id, i) => { const e = s.ents[id]; return angOf(s.pts[c.f[i] ? e.b : e.a], s.pts[c.f[i] ? e.a : e.b]); });
  return wrap(a[1] - a[0]);
}
function variables(s) {
  const V = [];
  for (const id in s.pts) if (id !== 'O') V.push([s.pts[id], 0, id], [s.pts[id], 1, id]);
  for (const id in s.ents) if (s.ents[id].t === 'circle') V.push([s.ents[id], 'r', id]);
  return V;
}
export function jacobian(R, V) {
  const J = R.map(() => new Float64Array(V.length)), h = 1e-6;
  V.forEach(([o, k], j) => {
    const x = o[k];
    o[k] = x + h; const up = R.map(f => f());
    o[k] = x - h; R.forEach((f, i) => { J[i][j] = (up[i] - f()) / (2 * h); });
    o[k] = x;
  });
  return J;
}
function linsolve(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let m = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
    [A[c], A[m]] = [A[m], A[c]]; [b[c], b[m]] = [b[m], b[c]];
    const d = A[c][c]; if (Math.abs(d) < 1e-300) continue;
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / d; if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let v = b[r]; for (let k = r + 1; k < n; k++) v -= A[r][k] * x[k];
    x[r] = Math.abs(A[r][r]) < 1e-300 ? 0 : v / A[r][r];
  }
  return x;
}
/** Löst alle Bedingungen mit kleinster Verschiebung. `hold` = Punkt-IDs, die möglichst liegen bleiben. */
export function solve(s, hold = []) {
  const R = residuals(s), V = variables(s);
  if (!R.length) return true;
  return minNorm(R, V, V.map(v => hold.includes(v[2]) ? 1e-4 : 1)) < 1e-5 && Object.values(s.ents).every(q => q.t !== 'circle' || q.r > 1e-6);
}
/** Gedämpftes Gauß-Newton-Verfahren mit gewichteter kleinster Änderung. Liefert den Restfehler. */
export function minNorm(R, V, W, max = 60) {
  const ev = () => R.map(f => f()), nrm = r => r.reduce((a, x) => a + x * x, 0);
  let r = ev(), e = nrm(r);
  for (let it = 0; it < max && Math.sqrt(e) > 1e-9; it++) {
    const J = jacobian(R, V), m = R.length, A = [];
    let tr = 0;
    for (let i = 0; i < m; i++) {
      A.push(new Float64Array(m));
      for (let j = 0; j < m; j++) { let v = 0; for (let k = 0; k < V.length; k++) v += J[i][k] * W[k] * J[j][k]; A[i][j] = v; }
      tr += A[i][i];
    }
    for (let i = 0; i < m; i++) A[i][i] += 1e-10 * tr / m + 1e-14;
    const y = linsolve(A, r.map(x => -x)), x0 = V.map(([o, k]) => o[k]);
    const dx = V.map((_, k) => { let v = 0; for (let i = 0; i < m; i++) v += J[i][k] * y[i]; return v * W[k]; });
    let t = 1, ok = false;
    for (let b = 0; b < 14; b++, t /= 2) {
      V.forEach(([o, k], i) => { o[k] = x0[i] + t * dx[i]; });
      const r2 = ev(), e2 = nrm(r2);
      if (e2 < e) { r = r2; e = e2; ok = true; break; }
    }
    if (!ok) { V.forEach(([o, k], i) => { o[k] = x0[i]; }); break; }
  }
  return Math.sqrt(e);
}
/** Zeilenstufenform in J; liefert die Pivotspalten. */
export function reduce(J, n, eps = 1e-5) {
  const piv = []; let row = 0;
  for (let c = 0; c < n && row < J.length; c++) {
    let m = row; for (let r = row; r < J.length; r++) if (Math.abs(J[r][c]) > Math.abs(J[m][c])) m = r;
    if (Math.abs(J[m][c]) < eps) continue;
    [J[row], J[m]] = [J[m], J[row]];
    const d = J[row][c]; for (let k = 0; k < n; k++) J[row][k] /= d;
    for (let r = 0; r < J.length; r++) if (r !== row && J[r][c]) { const f = J[r][c]; for (let k = 0; k < n; k++) J[r][k] -= f * J[row][k]; }
    piv.push(c); row++;
  }
  return piv;
}
/** Freiheitsgrade + Menge der voll bestimmten Punkte/Kreise. */
export function analyse(s) {
  const R = residuals(s), V = variables(s), J = jacobian(R, V), n = V.length, piv = reduce(J, n);
  const free = []; for (let c = 0; c < n; c++) if (!piv.includes(c)) free.push(c);
  const okV = new Set(piv.filter((c, i) => free.every(f => Math.abs(J[i][f]) < 1e-5)));
  const def = new Set(['O']), bad = new Set();
  V.forEach((v, i) => { if (!okV.has(i)) bad.add(v[2]); });
  V.forEach(v => { if (!bad.has(v[2])) def.add(v[2]); });
  for (const id in s.ents) { const e = s.ents[id]; if (ptsOf(e).every(p => def.has(p)) && (e.t !== 'circle' || !bad.has(id))) def.add(id); else def.delete(id); }
  return { dof: n - piv.length, rank: piv.length, rows: R.length, def };
}
/** Fügt eine Bedingung hinzu; macht sie rückgängig, wenn sie redundant oder widersprüchlich ist. */
export function tryCon(s, c) {
  const back = JSON.stringify(s), before = analyse(s);
  addCon(s, c);
  const ok = solve(s), after = analyse(s), gain = after.rank - before.rank;
  if (ok && gain > 0) return null;
  Object.assign(s, JSON.parse(back));
  return ok ? 'redundant' : 'conflict';
}
export function measureDim(s, c) {
  const P = s.pts, E = s.ents, [p, q] = c.p || [], [e] = c.e || [];
  switch (c.t) {
    case 'dist': return dist(P[p], P[q]);
    case 'dx': return Math.abs(P[q][0] - P[p][0]);
    case 'dy': return Math.abs(P[q][1] - P[p][1]);
    case 'pl': { const a = P[E[e].a], b = P[E[e].b]; return Math.abs(cross(sub(b, a), sub(P[p], a))) / dist(a, b); }
    case 'ang': return Math.abs(angDim(s, c)) * 180 / Math.PI;
    case 'dia': return 2 * rOf(s, E[e]);
    case 'rad': return rOf(s, E[e]);
  }
}
/** Setzt Vorzeichen/Anfangswert einer neuen Bemaßung aus der aktuellen Geometrie. */
export function initDim(s, c) {
  const P = s.pts, E = s.ents, [p, q] = c.p || [], [e, f] = c.e || [];
  if (c.t === 'dx') c.s = P[q][0] >= P[p][0] ? 1 : -1;
  if (c.t === 'dy') c.s = P[q][1] >= P[p][1] ? 1 : -1;
  if (c.t === 'pl') { const a = P[E[e].a], b = P[E[e].b]; c.s = cross(sub(b, a), sub(P[p], a)) >= 0 ? 1 : -1; }
  if (c.t === 'ang') {
    const x = lineX(s, E[e], E[f]);
    c.f = [e, f].map(id => { const l = E[id]; return x ? dist(P[l.a], x) > dist(P[l.b], x) : false; });
    c.s = angDim(s, c) >= 0 ? 1 : -1;
  }
  c.v = +measureDim(s, c).toFixed(4);
  return c;
}
export function lineX(s, l, m) {
  const a = s.pts[l.a], d = sub(s.pts[l.b], a), b = s.pts[m.a], e = sub(s.pts[m.b], b), k = cross(d, e);
  if (Math.abs(k) < 1e-9 * Math.hypot(...d) * Math.hypot(...e)) return null;
  const t = cross(sub(b, a), e) / k; return [a[0] + d[0] * t, a[1] + d[1] * t];
}

/* ---------- Schnittpunkte, Trimmen, Verrunden ---------- */
export function onArc(s, e, p) { const o = s.pts[e.o], a = angOf(o, s.pts[e.a]); return mod(angOf(o, p) - a) <= mod(angOf(o, s.pts[e.b]) - a) + 1e-9; }
function meet(s, e, f) {
  const P = s.pts; let out = [];
  if (e.t === 'line' && f.t === 'line') { const x = lineX(s, e, f); if (x) out = [x]; }
  else if (e.t === 'line' || f.t === 'line') {
    const [l, c] = e.t === 'line' ? [e, f] : [f, e], a = P[l.a], d = sub(P[l.b], a), o = P[c.o], r = rOf(s, c);
    const A = dot(d, d), B = dot(d, sub(a, o)), C = dot(sub(a, o), sub(a, o)) - r * r, D = B * B - A * C;
    if (D >= 0) out = [(-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A].map(t => [a[0] + d[0] * t, a[1] + d[1] * t]);
  } else {
    const a = P[e.o], b = P[f.o], r = rOf(s, e), q = rOf(s, f), d = dist(a, b);
    if (d > 1e-9 && d <= r + q && d >= Math.abs(r - q)) {
      const x = (d * d + r * r - q * q) / (2 * d), y = Math.sqrt(Math.max(0, r * r - x * x)), u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
      out = [1, -1].map(k => [a[0] + u[0] * x - u[1] * y * k, a[1] + u[1] * x + u[0] * y * k]);
    }
  }
  const on = (g, p) => {
    if (g.t === 'line') { const a = P[g.a], d = sub(P[g.b], a), t = dot(sub(p, a), d) / dot(d, d); return t > -1e-6 && t < 1 + 1e-6; }
    return g.t === 'circle' || onArc(s, g, p) || dist(p, P[g.a]) < 1e-6;
  };
  return out.filter(p => on(e, p) && on(f, p));
}
export function trim(s, id, at) {
  const e = s.ents[id], P = s.pts; if (!e || e.t === 'point') return;
  if (e.t === 'spline') { delete s.ents[id]; cleanup(s); return; }
  const par = e.t === 'line'
    ? p => dot(sub(p, P[e.a]), sub(P[e.b], P[e.a])) / dist(P[e.a], P[e.b]) ** 2
    : p => { const a0 = e.t === 'arc' ? angOf(P[e.o], P[e.a]) : 0; return mod(angOf(P[e.o], p) - a0); };
  const end = e.t === 'line' ? 1 : e.t === 'arc' ? mod(angOf(P[e.o], P[e.b]) - angOf(P[e.o], P[e.a])) : TAU;
  const cuts = [];
  for (const k in s.ents) if (k !== id && s.ents[k].t !== 'point' && s.ents[k].t !== 'spline') for (const p of meet(s, e, s.ents[k])) {
    const t = par(p), own = e.t === 'circle' ? false : t < 1e-6 || t > end - 1e-6;
    if (!own && !cuts.some(c => Math.abs(c.t - t) < 1e-6)) cuts.push({ t, p, k });
  }
  cuts.sort((a, b) => a.t - b.t);
  const T = par(at);
  const mk = c => {
    const ex = Object.keys(P).find(k => dist(P[k], c.p) < 1e-6); if (ex) return ex;
    const n = addPt(s, ...c.p); s.cons.push({ id: 'c' + s.n++, t: s.ents[c.k].t === 'line' ? 'pol' : 'poc', p: [n], e: [c.k] }); return n;
  };
  if (e.t === 'circle') {
    if (cuts.length < 2) delete s.ents[id];
    else {
      const hi = cuts.find(c => c.t > T) || cuts[0], lo = [...cuts].reverse().find(c => c.t < T) || cuts.at(-1);
      const a = mk(hi), b = mk(lo); s.ents[id] = { t: 'arc', o: e.o, a, b, ...(e.c && { c: true }) };
    }
  } else {
    const lo = [...cuts].reverse().find(c => c.t < T), hi = cuts.find(c => c.t > T);
    if (!lo && !hi) delete s.ents[id];
    else if (!lo) e.a = mk(hi);
    else if (!hi) e.b = mk(lo);
    else {
      const n = { ...e, a: mk(hi) }; e.b = mk(lo); const nid = addEnt(s, n);
      if (e.t === 'line') addCon(s, { t: 'col', e: [id, nid] });
    }
  }
  cleanup(s); solve(s);
}
export function filletCorner(s, pid, r) {
  const ls = Object.entries(s.ents).filter(([, e]) => e.t === 'line' && !e.c && (e.a === pid || e.b === pid));
  if (ls.length !== 2) return 'Die Ecke muss aus genau zwei Linien bestehen.';
  const p = s.pts[pid], dirs = ls.map(([, e]) => { const q = s.pts[e.a === pid ? e.b : e.a], l = dist(p, q); return { l, u: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }; });
  const al = Math.acos(Math.max(-1, Math.min(1, dot(dirs[0].u, dirs[1].u))));
  if (al < 0.01 || al > Math.PI - 0.01) return 'Die Linien liegen auf einer Geraden.';
  const d = r / Math.tan(al / 2);
  if (dirs.some(x => x.l <= d + 1e-6)) return 'Der Radius ist zu groß für diese Ecke.';
  const t = dirs.map(x => addPt(s, p[0] + x.u[0] * d, p[1] + x.u[1] * d));
  const b = [dirs[0].u[0] + dirs[1].u[0], dirs[0].u[1] + dirs[1].u[1]], bl = Math.hypot(...b), h = r / Math.sin(al / 2);
  const o = addPt(s, p[0] + b[0] / bl * h, p[1] + b[1] / bl * h);
  ls.forEach(([, e], i) => { if (e.a === pid) e.a = t[i]; else e.b = t[i]; });
  const ccw = cross(sub(s.pts[t[0]], s.pts[o]), sub(s.pts[t[1]], s.pts[o])) > 0;
  const a = addEnt(s, { t: 'arc', o, a: ccw ? t[0] : t[1], b: ccw ? t[1] : t[0] });
  cleanup(s);
  ls.forEach(([id]) => addCon(s, { t: 'tan', e: [id, a] }));
  addCon(s, { t: 'rad', e: [a], v: r, pos: [p[0] - b[0] / bl * r * .6, p[1] - b[1] / bl * r * .6] });
  solve(s);
}

/* ---------- Spline und Offset ---------- */
const ptsList = (s, e) => [e.a, ...e.m, e.b].map(p => s.pts[p]);
/** Glatte Kurve durch Punkte als kubische Béziers [[c1, c2, ende], ...]. */
export function bezier(P, closed) {
  const n = P.length - 1, L = [], U = []; for (let i = 0; i < n; i++) { L.push(dist(P[i], P[i + 1]) || 1e-9); U.push(sub(P[i + 1], P[i]).map(x => x / L[i])); }
  if (n === 1) return [[P[0], P[1], P[1]].map((p, i) => i === 0 ? [P[0][0] + U[0][0] * L[0] / 3, P[0][1] + U[0][1] * L[0] / 3] : i === 1 ? [P[1][0] - U[0][0] * L[0] / 3, P[1][1] - U[0][1] * L[0] / 3] : p)];
  const T = P.map((_, i) => { const a = i > 0 ? i - 1 : n - 1, b = i < n ? i : 0; return (i > 0 && i < n) || closed ? [0, 1].map(k => (U[a][k] * L[a] + U[b][k] * L[b]) / (L[a] + L[b])) : null; });
  if (!closed) { T[0] = [0, 1].map(k => (3 * U[0][k] - T[1][k]) / 2); T[n] = [0, 1].map(k => (3 * U[n - 1][k] - T[n - 1][k]) / 2); }
  return U.map((_, i) => [[0, 1].map(k => P[i][k] + T[i][k] * L[i] / 3), [0, 1].map(k => P[i + 1][k] - T[i + 1][k] * L[i] / 3), P[i + 1]]);
}
export function bezPoly(p, bz) { const out = [p]; for (const [a, b, c] of bz) { for (let i = 1; i <= 14; i++) { const t = i / 14, u = 1 - t; out.push([0, 1].map(k => u ** 3 * p[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t ** 3 * c[k])); } p = c; } return out; }
const lineHit = (p, u, q, v) => { const k = cross(u, v); if (Math.abs(k) < 1e-9) return []; const t = cross(sub(q, p), v) / k; return [[p[0] + u[0] * t, p[1] + u[1] * t]]; };
/** Versetzt eine Konturkette um d nach links (Laufrichtung). */
export function offsetSegs(segs, d, closed) {
  const G = segs.map(g => {
    if (g.t === 'bez') throw Error('Splines lassen sich nicht versetzen.');
    if (g.t === 'line') { const l = dist(g.p, g.q), u = [(g.q[0] - g.p[0]) / l, (g.q[1] - g.p[1]) / l], m = p => [p[0] - u[1] * d, p[1] + u[0] * d]; return { t: 'line', u, p: m(g.p), q: m(g.q) }; }
    const r = g.r + (g.ccw ? -d : d); if (r < 1e-6) throw Error('Der Abstand ist größer als ein Bogenradius.'); const m = p => [g.o[0] + (p[0] - g.o[0]) * r / g.r, g.o[1] + (p[1] - g.o[1]) * r / g.r]; return { t: 'arc', o: g.o, r, ccw: g.ccw, p: m(g.p), q: m(g.q) };
  });
  const hits = (a, b) => {
    if (a.t === 'line' && b.t === 'line') return lineHit(a.p, a.u, b.p, b.u);
    if (a.t === 'line' || b.t === 'line') { const [l, c] = a.t === 'line' ? [a, b] : [b, a], w = sub(l.p, c.o), B = dot(l.u, w), D = B * B - dot(w, w) + c.r ** 2; return D < 0 ? [] : [-B - Math.sqrt(D), -B + Math.sqrt(D)].map(t => [l.p[0] + l.u[0] * t, l.p[1] + l.u[1] * t]); }
    const e = dist(a.o, b.o); if (e < 1e-9 || e > a.r + b.r || e < Math.abs(a.r - b.r)) return []; const x = (e * e + a.r ** 2 - b.r ** 2) / (2 * e), y = Math.sqrt(Math.max(0, a.r ** 2 - x * x)), u = [(b.o[0] - a.o[0]) / e, (b.o[1] - a.o[1]) / e]; return [1, -1].map(k => [a.o[0] + u[0] * x - u[1] * y * k, a.o[1] + u[1] * x + u[0] * y * k]);
  };
  for (let i = 0; i < G.length - (closed ? 0 : 1); i++) {
    const a = G[i], b = G[(i + 1) % G.length]; if (dist(a.q, b.p) < 1e-6) { b.p = a.q; continue; }
    const v = segs[i].q, h = hits(a, b).sort((x, y) => dist(x, v) - dist(y, v))[0]; if (!h) throw Error('Dieser Abstand passt nicht zur Kontur.'); a.q = b.p = h;
  }
  G.forEach((g, i) => {
    if (g.t === 'line') { if (dot(sub(g.q, g.p), g.u) <= 1e-9) throw Error('Der Abstand ist zu groß für die Kontur.'); return; }
    const a = angOf(g.o, g.p), w = g.ccw ? mod(angOf(g.o, g.q) - a) : -mod(a - angOf(g.o, g.q)); g.m = [g.o[0] + g.r * Math.cos(a + w / 2), g.o[1] + g.r * Math.sin(a + w / 2)];
  });
  return G;
}
export function offsetEnt(s, id, d) {
  const e = s.ents[id]; if (!e || e.t === 'point') return 'Eine Linie, einen Bogen oder Kreis wählen.';
  try {
    if (e.t === 'circle') { if (e.r + d <= 0) return 'Der Abstand ist zu groß.'; addEnt(s, { t: 'circle', o: e.o, r: e.r + d }); return; }
    const c = chains(s).find(c => c.segs.some(g => g.id === id)); if (!c) return 'Konstruktionslinien lassen sich nicht versetzen.';
    const ccw = c.closed && area(c.segs.flatMap(g => g.pts.slice(0, -1))) > 0, G = offsetSegs(c.segs, c.closed && ccw ? -d : d, c.closed), P = G.map(g => addPt(s, ...g.p)); if (c.closed) P.push(P[0]); else P.push(addPt(s, ...G.at(-1).q));
    G.forEach((g, i) => { const n = g.t === 'line' ? addEnt(s, { t: 'line', a: P[i], b: P[i + 1] }) : addEnt(s, { t: 'arc', o: addPt(s, ...g.o), a: P[g.ccw ? i : i + 1], b: P[g.ccw ? i + 1 : i] }); if (g.t === 'line') { const o = c.segs[i].id; for (const k of ['H', 'V']) if (s.cons.some(q => q.t === k && q.e?.[0] === o)) addCon(s, { t: k, e: [n] }); } });
  } catch (x) { return x.message; }
}
/** Mehrere Maße in kleinen Schritten setzen; bei Misserfolg bleibt alles wie vorher. */
export function setDims(s, list) {
  const back = JSON.stringify(s), L = list.map(([id, v]) => { const c = s.cons.find(c => c.id === id); return [c, c.v, v]; }); let ok = true;
  for (let i = 1; i <= 8 && ok; i++) { for (const [c, a, b] of L) c.v = a + (b - a) * i / 8; ok = solve(s); }
  if (!ok) Object.assign(s, JSON.parse(back)); return ok;
}

/* ---------- Profile ---------- */
export function arcMid(s, e, f = .5) {
  const o = s.pts[e.o], a = angOf(o, s.pts[e.a]), w = mod(angOf(o, s.pts[e.b]) - a) || TAU, r = rOf(s, e);
  return [o[0] + r * Math.cos(a + w * f), o[1] + r * Math.sin(a + w * f)];
}
export function poly(s, e, n = 32) {
  if (e.t === 'line') return [s.pts[e.a], s.pts[e.b]];
  if (e.t === 'point') return [];
  if (e.t === 'spline') return bezPoly(s.pts[e.a], bezier(ptsList(s, e), e.a === e.b));
  const o = s.pts[e.o], out = [];
  if (e.t === 'circle') for (let i = 0; i <= n * 2; i++) out.push([o[0] + e.r * Math.cos(TAU * i / n / 2), o[1] + e.r * Math.sin(TAU * i / n / 2)]);
  else for (let i = 0; i <= n; i++) out.push(arcMid(s, e, i / n));
  return out;
}
function chains(s) {
  const segs = Object.values(s.ents).filter(e => !e.c && ['line', 'arc', 'spline'].includes(e.t)), key = {};
  const ids_ = new Map(Object.entries(s.ents).map(([k, e]) => [e, k]));
  const ids = [...new Set(segs.flatMap(e => [e.a, e.b]))];
  for (const p of ids) key[p] = ids.find(q => dist(s.pts[p], s.pts[q]) < 1e-4);
  const at = {}; for (const e of segs) for (const p of [e.a, e.b]) (at[key[p]] ||= []).push(e);
  for (const k in at) if (at[k].length > 2) throw Error('Skizze verzweigt sich an einem Punkt. Überstehende Linien trimmen oder als Konstruktion setzen.');
  const left = new Set(segs), out = [];
  const starts = [...Object.keys(at).filter(k => at[k].length === 1), ...Object.keys(at)];
  for (const st of starts) {
    let cur = st, e = at[st].find(x => left.has(x)); if (!e) continue;
    const c = { segs: [], closed: false };
    while (e) {
      left.delete(e); const fwd = key[e.a] === cur, nx = key[fwd ? e.b : e.a];
      let bz; if (e.t === 'spline') { const l = ptsList(s, e); bz = bezier(fwd ? l : l.reverse(), e.a === e.b); }
      c.segs.push({ t: bz ? 'bez' : e.t, id: ids_.get(e), p: s.pts[cur], q: s.pts[nx], ...(bz && { bz }), ...(e.t === 'arc' && { m: arcMid(s, e), o: s.pts[e.o], r: rOf(s, e), ccw: fwd }), pts: fwd ? poly(s, e, 24) : poly(s, e, 24).reverse() });
      cur = nx; e = at[cur].find(x => left.has(x));
    }
    c.closed = cur === st; out.push(c);
  }
  return out;
}
const area = p => { let a = 0; for (let i = 0; i < p.length; i++) a += cross(p[i], p[(i + 1) % p.length]); return a / 2; };
const inside = (p, g) => { let r = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) if ((g[i][1] > p[1]) !== (g[j][1] > p[1]) && p[0] < (g[j][0] - g[i][0]) * (p[1] - g[i][1]) / (g[j][1] - g[i][1]) + g[i][0]) r = !r; return r; };
export const chainsOf = s => chains(s);
/** Geschlossene Konturen mit Verschachtelungstiefe (gerade = Material, ungerade = Loch). */
export function profile(s) {
  const cs = chains(s), loops = cs.filter(c => c.closed).map(c => ({ segs: c.segs, pts: c.segs.flatMap(g => g.pts.slice(0, -1)) }));
  if (cs.some(c => !c.closed)) throw Error('Skizze enthält eine offene Kontur. Endpunkte verbinden oder Linien als Konstruktion setzen.');
  for (const e of Object.values(s.ents)) if (e.t === 'circle' && !e.c) loops.push({ circle: { o: s.pts[e.o], r: e.r }, pts: poly(s, e).slice(0, -1) });
  if (!loops.length) throw Error('Skizze enthält keine geschlossene Kontur.');
  for (const l of loops) l.area = Math.abs(area(l.pts));
  for (const l of loops) l.depth = loops.filter(m => m !== l && m.area > l.area && l.pts.every(p => inside(p, m.pts))).length;
  return loops.sort((a, b) => a.depth - b.depth);
}
export function path(s) {
  const c = chains(s);
  if (c.length === 0) { const e = Object.values(s.ents).find(x => x.t === 'circle' && !x.c); if (e) return { circle: { o: s.pts[e.o], r: e.r } }; }
  if (c.length !== 1) throw Error('Der Pfad muss aus genau einer zusammenhängenden Kontur bestehen.');
  return c[0];
}
