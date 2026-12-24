// Vektoren, Lagen und Wiederfinden von Flächen/Kanten (Kernel und Oberfläche gemeinsam).
export const V = {
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(...a), norm: a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); },
};
export const dist = (a, b) => V.len(V.add(a, b, -1));
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qrot = (q, v) => { const u = [q[0], q[1], q[2]], t = V.cross(u, v).map(x => 2 * x); return V.add(V.add(v, t, q[3]), V.cross(u, t)); };
export const qvec = w => { const a = V.len(w); if (a < 1e-12) return [w[0] / 2, w[1] / 2, w[2] / 2, 1]; const s = Math.sin(a / 2) / a; return [w[0] * s, w[1] * s, w[2] * s, Math.cos(a / 2)]; };
export const qnorm = q => { const l = Math.hypot(...q); return q.map(x => x / l); };
/** Kürzeste Drehung von Richtung a nach b. */
export function qbetween(a, b) {
  const d = V.dot(a, b); if (d < -1 + 1e-9) { const p = V.norm(V.cross(a, Math.abs(a[0]) < .8 ? [1, 0, 0] : [0, 1, 0])); return [...p, 0]; }
  return qnorm([...V.cross(a, b), 1 + d]);
}
export function find(list, ref, what) {
  const same = list.filter(x => x.type === ref.type);
  const near = same.map(x => [dist(x.c, ref.c) + (ref.n && x.n ? 5 * dist(x.n, ref.n) : 0), x]).sort((a, b) => a[0] - b[0]);
  if (near[0]?.[0] < 1e-3) return near[0][1].i;
  if (ref.count === list.length && list[ref.i]?.type === ref.type) return ref.i;
  const ok = near.find(([, x]) => (!ref.d || !(x.d || x.ax) || Math.abs(V.dot(x.d || x.ax.d, ref.d)) > .99) && (!(ref.type === 'PLANE') || V.dot(x.n, ref.n) > .99));
  if (!ok) throw Error(what + ' wurde im geänderten Modell nicht mehr gefunden. Auswahl bitte erneuern.');
  return ok[1].i;
}
