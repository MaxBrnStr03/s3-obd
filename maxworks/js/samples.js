// Beispielteile, als echte Feature-Bäume aufgebaut.
import { newSketch, addPt, addEnt, addCon } from './sketch.js';
export const std = v => ({ k: 'std', v });
export function rect(s, x, y, w, h, dims = true) {
  const p = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(q => addPt(s, ...q));
  const l = p.map((a, i) => addEnt(s, { t: 'line', a, b: p[(i + 1) % 4] }));
  l.forEach((e, i) => addCon(s, { t: i % 2 ? 'V' : 'H', e: [e] }));
  if (dims) { addCon(s, { t: 'dist', p: [p[0], p[1]], v: w, pos: [x + w / 2, y - 12] }); addCon(s, { t: 'dist', p: [p[1], p[2]], v: h, pos: [x + w + 12, y + h / 2] }); }
  return { p, l };
}
export function crect(s, w, h) {
  const r = rect(s, -w / 2, -h / 2, w, h), d = addEnt(s, { t: 'line', a: r.p[0], b: r.p[2], c: true });
  addCon(s, { t: 'mid', p: ['O'], e: [d] }); return r;
}
export const circ = (s, o, r, pos, c) => { const e = addEnt(s, { t: 'circle', o, r, ...(c && { c }) }); addCon(s, { t: 'dia', e: [e], v: 2 * r, pos }); return e; };
export const S = f => { const s = newSketch(); f(s); return s; };
export const face = (c, n) => ({ k: 'face', ref: { type: 'PLANE', c, n, i: -1, count: -1 } });
export const doc = (name, material, features) => ({ v: 1, name, material, features });

export const SAMPLES = {
  bock: () => doc('Lagerbock', 'alu', [
    { id: 'f1', type: 'sketch', name: 'Skizze1', plane: std('XZ'), sk: S(s => crect(s, 120, 60)) },
    { id: 'f2', type: 'extrude', name: 'Grundplatte', sketch: 'f1', op: 'add', end: 'blind', depth: 14, flip: false },
    { id: 'f3', type: 'sketch', name: 'Skizze2', plane: std('XY'), sk: S(s => {
      const o = addPt(s, 0, 62), a = addPt(s, 28, 62), b = addPt(s, -28, 62), c = addPt(s, -28, 10), d = addPt(s, 28, 10);
      const arc = addEnt(s, { t: 'arc', o, a, b }), l1 = addEnt(s, { t: 'line', a: b, b: c }), l2 = addEnt(s, { t: 'line', a: c, b: d }), l3 = addEnt(s, { t: 'line', a: d, b: a });
      addCon(s, { t: 'V', p: ['O', o] }); addCon(s, { t: 'V', e: [l1] }); addCon(s, { t: 'H', e: [l2] }); addCon(s, { t: 'V', e: [l3] });
      addCon(s, { t: 'H', p: [o, a] }); addCon(s, { t: 'H', p: [o, b] });
      addCon(s, { t: 'rad', e: [arc], v: 28, pos: [34, 90] }); addCon(s, { t: 'dy', p: ['O', o], s: 1, v: 62, pos: [-46, 31] }); addCon(s, { t: 'dy', p: ['O', c], s: 1, v: 10, pos: [-36, 5] });
    }) },
    { id: 'f4', type: 'extrude', name: 'Lagerauge', sketch: 'f3', op: 'add', end: 'mid', depth: 36, flip: false },
    { id: 'f5', type: 'sketch', name: 'Skizze3', plane: std('XY'), sk: S(s => { const o = addPt(s, 0, 62); addCon(s, { t: 'V', p: ['O', o] }); addCon(s, { t: 'dy', p: ['O', o], s: 1, v: 62, pos: [-40, 31] }); circ(s, o, 16, [26, 88]); }) },
    { id: 'f6', type: 'extrude', name: 'Lagerbohrung', sketch: 'f5', op: 'cut', end: 'both', depth: 10, flip: false },
    { id: 'f7', type: 'sketch', name: 'Skizze4', plane: face([0, 14, 0], [0, 1, 0]), sk: S(s => {
      const p = addPt(s, 46, 18); addEnt(s, { t: 'point', a: p }); addCon(s, { t: 'dx', p: ['O', p], s: 1, v: 46, pos: [23, 40] }); addCon(s, { t: 'dy', p: ['O', p], s: 1, v: 18, pos: [72, 9] });
    }) },
    { id: 'f8', type: 'hole', name: 'Bohrung M8', sketch: 'f7', kind: 'cbore', size: 'M8', d: 9, d2: 15, h2: 8.6, end: 'through', depth: 20, flip: false },
    { id: 'f9', type: 'mirror', name: 'Spiegeln1', plane: std('YZ'), feats: ['f8'], body: false },
    { id: 'f10', type: 'mirror', name: 'Spiegeln2', plane: std('XY'), feats: ['f8', 'f9'], body: false },
    { id: 'f11', type: 'fillet', name: 'Verrundung1', r: 10, edges: [[-60, -30], [60, -30], [60, 30], [-60, 30]].map(([x, z]) => ({ type: 'LINE', c: [x, 7, z], d: [0, 1, 0], i: -1, count: -1 })) },
  ]),
  flansch: () => doc('Flansch', 'stahl', [
    { id: 'f1', type: 'sketch', name: 'Skizze1', plane: std('XY'), sk: S(s => {
      const P = [[15, 0], [60, 0], [60, 12], [30, 12], [30, 45], [15, 45]].map(q => addPt(s, ...q));
      const l = P.map((a, i) => addEnt(s, { t: 'line', a, b: P[(i + 1) % 6] })); l.forEach((e, i) => addCon(s, { t: i % 2 ? 'V' : 'H', e: [e] }));
      const t = addPt(s, 0, 50), ax = addEnt(s, { t: 'line', a: 'O', b: t, c: true }); addCon(s, { t: 'V', e: [ax] }); addCon(s, { t: 'H', p: ['O', P[0]] });
      [['dx', 'O', P[0], 15, [8, -8]], ['dx', 'O', P[1], 60, [30, -16]], ['dy', P[1], P[2], 12, [70, 6]], ['dx', 'O', P[4], 30, [15, 54]], ['dy', P[0], P[5], 45, [-10, 22]], ['dy', 'O', t, 50, [-20, 25]]].forEach(([t, a, b, v, pos]) => addCon(s, { t, p: [a, b], s: 1, v, pos }));
    }) },
    { id: 'f2', type: 'revolve', name: 'Rotation1', sketch: 'f1', op: 'add', axis: 'line', angle: 360, flip: false },
    { id: 'f3', type: 'sketch', name: 'Skizze2', plane: std('XZ'), sk: S(s => { const o = addPt(s, 46, 0); addCon(s, { t: 'H', p: ['O', o] }); addCon(s, { t: 'dx', p: ['O', o], s: 1, v: 46, pos: [23, -10] }); circ(s, o, 5.5, [58, 14]); }) },
    { id: 'f4', type: 'extrude', name: 'Lochkreisbohrung', sketch: 'f3', op: 'cut', end: 'both', depth: 10, flip: false },
    { id: 'f5', type: 'cpattern', name: 'Kreismuster1', feats: ['f4'], axis: std('Y'), n: 6, angle: 360 },
    { id: 'f6', type: 'chamfer', name: 'Fase1', r: 2, edges: [{ type: 'CIRCLE', c: [-30, 45, 0], i: -1, count: -1 }] },
  ]),
  gehaeuse: () => doc('Gehäuse', 'abs', [
    { id: 'f1', type: 'sketch', name: 'Skizze1', plane: std('XZ'), sk: S(s => crect(s, 100, 64)) },
    { id: 'f2', type: 'extrude', name: 'Grundkörper', sketch: 'f1', op: 'add', end: 'blind', depth: 32, flip: false },
    { id: 'f3', type: 'fillet', name: 'Verrundung1', r: 8, edges: [[-50, -32], [50, -32], [50, 32], [-50, 32]].map(([x, z]) => ({ type: 'LINE', c: [x, 16, z], d: [0, 1, 0], i: -1, count: -1 })) },
    { id: 'f4', type: 'shell', name: 'Wandung1', t: 2.5, faces: [{ type: 'PLANE', c: [0, 32, 0], n: [0, 1, 0], i: -1, count: -1 }] },
    { id: 'f5', type: 'sketch', name: 'Skizze2', plane: face([50, 16, 0], [1, 0, 0]), sk: S(s => {
      const o = addPt(s, 0, 16); addCon(s, { t: 'V', p: ['O', o] }); addCon(s, { t: 'dy', p: ['O', o], s: 1, v: 16, pos: [-20, 8] }); circ(s, o, 6, [14, 26]);
    }) },
    { id: 'f6', type: 'extrude', name: 'Kabeldurchführung', sketch: 'f5', op: 'cut', end: 'blind', depth: 10, flip: true },
  ]),
};
