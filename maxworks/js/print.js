// Netzwerkzeuge und Druckprüfung: Überhänge, dünne Wände, beste Lage.
/** Große Dreiecke teilen, damit Farben fein genug werden. Liefert {pos (9 je Dreieck), src}. */
export function refine(m, lim, max = 90000) {
  const out = [], src = [], F = new Int32Array(m.idx.length / 3); m.faces?.forEach(([s, n], i) => F.fill(i, s / 3, (s + n) / 3));
  const st = []; for (let t = m.idx.length / 3 - 1; t >= 0; t--) { const p = []; for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) p.push(m.pos[m.idx[t * 3 + k] * 3 + c]); st.push([p, F[t]]); }
  while (st.length) {
    const [p, f] = st.pop(); let b = -1, best = lim * lim; if (out.length / 9 + st.length < max) for (let k = 0; k < 3; k++) { const a = k * 3, c = (k + 1) % 3 * 3, d = (p[a] - p[c]) ** 2 + (p[a + 1] - p[c + 1]) ** 2 + (p[a + 2] - p[c + 2]) ** 2; if (d > best) { best = d; b = k; } }
    if (b < 0) { for (const x of p) out.push(x); src.push(f); continue; }
    const a = p.slice(b * 3, b * 3 + 3), c = p.slice((b + 1) % 3 * 3, (b + 1) % 3 * 3 + 3), o = p.slice((b + 2) % 3 * 3, (b + 2) % 3 * 3 + 3), h = [0, 1, 2].map(k => (a[k] + c[k]) / 2); st.push([[...a, ...h, ...o], f], [[...h, ...c, ...o], f]);
  }
  return { pos: new Float32Array(out), src: new Int32Array(src) };
}
export function triInfo(p) {
  const n = p.length / 9, N = new Float32Array(n * 3), A = new Float32Array(n), C = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) { const o = t * 9, u = [p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]], v = [p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]], x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0], l = Math.hypot(x, y, z) || 1; N.set([x / l, y / l, z / l], t * 3); A[t] = l / 2; for (let k = 0; k < 3; k++) C[t * 3 + k] = (p[o + k] + p[o + 3 + k] + p[o + 6 + k]) / 3; }
  return { N, A, C };
}
/** Strahltest über ein gleichmäßiges Gitter. */
export function caster(P) {
  const n = P.length / 9, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
  const ext = hi.map((x, k) => x - lo[k] + 1e-3), h = Math.max(Math.cbrt(ext[0] * ext[1] * ext[2] / n) * 1.5, Math.max(...ext) / 80), D = ext.map(e => Math.max(1, Math.ceil(e / h))), cells = new Map(), idc = (x, y, z) => x + D[0] * (y + D[1] * z), cl = (v, k) => Math.max(0, Math.min(D[k] - 1, Math.floor((v - lo[k]) / h)));
  for (let t = 0; t < n; t++) { const a = [], b = []; for (let k = 0; k < 3; k++) { const o = t * 9 + k; a.push(cl(Math.min(P[o], P[o + 3], P[o + 6]) - 1e-4, k)); b.push(cl(Math.max(P[o], P[o + 3], P[o + 6]) + 1e-4, k)); } for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) { const i = idc(x, y, z); let L = cells.get(i); if (!L) cells.set(i, L = []); L.push(t); } }
  return (o, d, far, ok) => {
    const c = [0, 1, 2].map(k => cl(o[k], k)), st = d.map(x => x > 0 ? 1 : -1), dt = d.map(x => Math.abs(x) < 1e-12 ? 1e30 : h / Math.abs(x)), tm = d.map((x, k) => Math.abs(x) < 1e-12 ? 1e30 : (lo[k] + (c[k] + (x > 0 ? 1 : 0)) * h - o[k]) / x); let best = far, hit = -1, t0 = 0;
    while (t0 <= best) {
      for (const t of cells.get(idc(...c)) || []) {
        const q = t * 9, e1 = [P[q + 3] - P[q], P[q + 4] - P[q + 1], P[q + 5] - P[q + 2]], e2 = [P[q + 6] - P[q], P[q + 7] - P[q + 1], P[q + 8] - P[q + 2]], px = d[1] * e2[2] - d[2] * e2[1], py = d[2] * e2[0] - d[0] * e2[2], pz = d[0] * e2[1] - d[1] * e2[0], det = e1[0] * px + e1[1] * py + e1[2] * pz; if (Math.abs(det) < 1e-14) continue;
        const tx = o[0] - P[q], ty = o[1] - P[q + 1], tz = o[2] - P[q + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < -1e-6 || u > 1 + 1e-6) continue; const qx = ty * e1[2] - tz * e1[1], qy = tz * e1[0] - tx * e1[2], qz = tx * e1[1] - ty * e1[0], v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < -1e-6 || u + v > 1 + 1e-6) continue; const w = (e2[0] * qx + e2[1] * qy + e2[2] * qz) / det; if (w > 1e-4 && w < best && (!ok || ok(t))) { best = w; hit = t; }
      }
      const k = tm[0] < tm[1] ? tm[0] < tm[2] ? 0 : 2 : tm[1] < tm[2] ? 1 : 2; t0 = tm[k]; tm[k] += dt[k]; c[k] += st[k]; if (c[k] < 0 || c[k] >= D[k]) break;
    }
    return hit < 0 ? null : { d: best, t: hit };
  };
}
export const UPS = { 'Y+': [0, 1, 0], 'Y-': [0, -1, 0], 'X+': [1, 0, 0], 'X-': [-1, 0, 0], 'Z+': [0, 0, 1], 'Z-': [0, 0, -1] };
function over(T, P, up, lim) {
  let lo = 1e9; for (let i = 0; i < P.length; i += 3) lo = Math.min(lo, P[i] * up[0] + P[i + 1] * up[1] + P[i + 2] * up[2]); let a = 0, bed = 0; const f = new Uint8Array(T.A.length);
  for (let t = 0; t < f.length; t++) { const o = t * 3, d = T.N[o] * up[0] + T.N[o + 1] * up[1] + T.N[o + 2] * up[2], z = T.C[o] * up[0] + T.C[o + 1] * up[1] + T.C[o + 2] * up[2] - lo; if (z < .05 && d < -.99) { bed += T.A[t]; continue; } if (d < -lim) { f[t] = 1; a += T.A[t]; } } return { a, bed, f };
}
/** mesh, up: Schlüssel aus UPS oder 'auto', wall: Mindestwand, ang: erlaubter Überhang gegen die Senkrechte. */
export function printCheck({ mesh, up = 'Y+', wall = .8, ang = 45 }) {
  let size = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < mesh.pos.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], mesh.pos[i]); hi[k] = Math.max(hi[k], mesh.pos[i]); } size = Math.hypot(...hi.map((x, k) => x - lo[k]));
  const { pos: P } = refine(mesh, size / 45), T = triInfo(P), lim = Math.sin(ang * Math.PI / 180) + 1e-4;
  if (up === 'auto') { const r = Object.keys(UPS).map(k => [k, over(T, P, UPS[k], lim)]).sort((a, b) => a[1].a - b[1].a - (a[1].bed - b[1].bed) * .15); up = r[0][0]; }
  const O = over(T, P, UPS[up], lim), cast = caster(P), cls = O.f; let thin = 0, min = Infinity;
  for (let t = 0; t < cls.length; t++) {
    if (T.A[t] < 1e-9) continue; const o = t * 3, n = [T.N[o], T.N[o + 1], T.N[o + 2]], r = cast([0, 1, 2].map(k => T.C[o + k] - n[k] * 1e-3), n.map(x => -x), Math.max(wall, 5), q => T.N[q * 3] * n[0] + T.N[q * 3 + 1] * n[1] + T.N[q * 3 + 2] * n[2] < -.6);
    if (r) { min = Math.min(min, r.d); if (r.d < wall - 1e-3) { cls[t] = 2; thin += T.A[t]; } }
  }
  const u = UPS[up], ax = u.findIndex(x => x), H = hi[ax] - lo[ax], B = [0, 1, 2].filter(k => k !== ax).map(k => hi[k] - lo[k]);
  return { pos: P, nor: T.N, cls, up, over: O.a, bed: O.bed, thin, min: isFinite(min) ? min : null, size: [Math.max(...B), Math.min(...B), H] };
}
