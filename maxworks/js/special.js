// Zahnräder, echte Gewinde, Blech mit Abwicklung und Profilrahmen (auf Basis von replicad).
import * as R from '../vendor/replicad.js';
import { V, dist } from './topo.js';
const tup = v => v.toTuple ? v.toTuple() : v, RAD = Math.PI / 180, need = (v, n) => { if (!(v > 0)) throw Error(n + ' muss größer als 0 sein.'); return v; };
const vol = s => { try { return R.measureVolume(s); } catch { return 0; } };
const perp = d => V.norm(V.cross(Math.abs(d[1]) > .9 ? [0, 0, 1] : [0, 1, 0], d));
const cyl = (o, d, r, h) => R.makeCylinder(r, h, o, d);

/* ---------- Stirnrad mit Evolventenflanken ---------- */
export function gearPoints({ m, z, bl = 0 }) {
  const a = 20 * RAD, r = m * z / 2, rb = r * Math.cos(a), ra = r + m, rf = r - 1.25 * m, inv = t => Math.tan(t) - t, pol = (q, w) => [q * Math.cos(w), q * Math.sin(w)];
  const half = q => Math.PI / (2 * z) - bl / (2 * r) + inv(a) - (q > rb ? inv(Math.acos(rb / q)) : 0), r0 = Math.max(rb, rf), q = k => r0 + (ra - r0) * k, S = [];
  for (let i = 0; i < z; i++) {
    const w = 2 * Math.PI * i / z, nx = w + 2 * Math.PI / z;
    if (rf < rb) S.push({ q: pol(r0, w - half(r0)) });
    S.push({ m: pol(q(.12), w - half(q(.12))), q: pol(q(.35), w - half(q(.35))) }, { m: pol(q(.65), w - half(q(.65))), q: pol(ra, w - half(ra)) }, { m: pol(ra, w), q: pol(ra, w + half(ra)) }, { m: pol(q(.65), w + half(q(.65))), q: pol(q(.35), w + half(q(.35))) }, { m: pol(q(.12), w + half(q(.12))), q: pol(r0, w + half(r0)) });
    if (rf < rb) S.push({ q: pol(rf, w + half(r0)) });
    S.push({ m: pol(rf, (w + nx) / 2), q: pol(rf, nx - half(r0)) });
  }
  return { start: pol(rf < rb ? rf : r0, -half(r0)), segs: S, r, ra, rf };
}
export function gear(fr, f) {
  const z = Math.round(f.z); need(f.m, 'Der Modul'); need(f.b, 'Die Breite'); if (!(z >= 8 && z <= 200)) throw Error('Die Zähnezahl muss zwischen 8 und 200 liegen.');
  const g = gearPoints({ m: f.m, z, bl: f.bl || 0 }), p = R.draw(g.start); g.segs.forEach((s, i) => { const q = i === g.segs.length - 1 ? g.start : s.q; if (s.m) p.threePointsArcTo(q, s.m); else p.lineTo(q); });
  if (f.bore && !(f.bore / 2 < g.rf - .2)) throw Error('Die Bohrung ist zu groß für dieses Zahnrad.');
  const o = V.add(V.add(fr.o, fr.x, f.px || 0), fr.y, f.py || 0), tw = f.beta ? 180 * f.b * Math.tan(f.beta * RAD) / (Math.PI * g.r) : 0;
  let s = p.close().sketchOnPlane(new R.Plane(o, fr.x, fr.n)).extrude(f.b, tw ? { twistAngle: tw } : {});
  if (f.bore) s = s.cut(cyl(V.add(o, fr.n, -1), fr.n, f.bore / 2, f.b + 2));
  return s;
}

/* ---------- Echtes Gewinde: Querschnitt verdreht austragen ---------- */
export const PITCH = { M3: .5, M4: .7, M5: .8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75, M16: 2, M20: 2.5 };
export function rod(o, d, r, p, L, dep = .6134 * p) {
  const rm = r - dep, f = Math.min(.4, dep * .57735 / p), cut = [0, .125, .125 + f, 1 - f, 1], T = 2 * Math.PI;
  const at = u => { const q = u < .125 ? r : u < .125 + f ? r - (u - .125) / f * dep : u < 1 - f ? rm : rm + (u - 1 + f) / f * dep; return [q * Math.cos(u * T), q * Math.sin(u * T)]; };
  const pen = R.draw(at(0)); for (let i = 0; i < 4; i++) { const a = cut[i], b = cut[i + 1]; pen.threePointsArcTo(i === 3 ? at(0) : at(b), at((a + b) / 2)); }
  return pen.close().sketchOnPlane(new R.Plane(o, perp(d), d)).extrude(L, { twistAngle: 360 * L / p });
}
export function thread(shape, face, g, f) {
  if (!g?.ax) throw Error('Eine Zylinderfläche wählen: Bolzen oder Bohrung.');
  const { o, d, r } = g.ax, h = face.edges.filter(e => e.geomType === 'CIRCLE').flatMap(e => [0, .5].map(t => V.dot(V.add(tup(e.pointAt(t)), o, -1), d))), z0 = Math.min(...h), z1 = Math.max(...h), full = z1 - z0; if (!(full > .01)) throw Error('Diese Fläche eignet sich nicht für ein Gewinde.');
  const p0 = tup(face.pointOnSurface(.5, .5)), n = V.norm(tup(face.normalAt(p0))), rad = V.add(V.add(p0, o, -1), d, -V.dot(V.add(p0, o, -1), d)), ext = V.dot(n, rad) > 0;
  const p = need(f.p, 'Die Steigung'), dn = ext ? 2 * r : f.size === 'frei' ? need(f.d, 'Der Durchmesser') : +f.size.slice(1), c = (f.c || 0) / 2; if (!ext && !(dn / 2 > r + .05)) throw Error(`Die Bohrung (Ø${+(2 * r).toFixed(2)}) muss kleiner als das Gewinde sein. Im Bohrungsassistenten „Kernloch“ wählen.`); if (r < p) throw Error('Die Steigung ist zu groß für diesen Durchmesser.');
  const u = V.norm(rad), stuff = (s, k) => { const q = V.add(V.add(V.add(o, d, s === 0 ? z0 : z1), d, s === 0 ? -.05 : .05), u, k); return vol(shape.intersect(R.makeSphere(.03).translate(q))) > 1e-9; }, block = [0, 1].map(s => stuff(s, ext ? r + .15 : r - .05));
  let from1 = block[0] && !block[1]; if (f.flip) from1 = !from1; const L = f.len > 0 && !f.all ? Math.min(f.len, full) : full, D = from1 ? d.map(x => -x) : d, a = V.add(o, d, from1 ? z1 : z0), over = block[from1 ? 1 : 0] ? 0 : p, over2 = L >= full - 1e-6 && !block[from1 ? 0 : 1] ? p : 0, s0 = V.add(a, D, -over), H = L + over + over2;
  if (H / p > 80) throw Error('Mehr als 80 Gewindegänge dauern zu lange. Länge verkürzen.');
  // Winziger Abstand (2 µm) zur vorhandenen Fläche, sonst scheitert der Verschnitt an deckungsgleichen Zylindern
  const core = ext ? rod(s0, D, r - Math.max(c, .002), p, H) : rod(s0, D, dn / 2 + c, p, H, dn / 2 + c - r - .002); return ext ? cyl(s0, D, r + 1, H).cut(core) : core;
}

/* ---------- Blech ---------- */
const kind = f => f.geomType, nrm = f => V.norm(tup(f.normalAt()));
export function flange(shape, edge, f, sh) {
  const t = sh.t, ri = f.r > 0 ? f.r : sh.r; if (edge.geomType !== 'LINE') throw Error('Eine gerade Blechkante wählen.');
  const A = tup(edge.pointAt(0)), B = tup(edge.pointAt(1)), len = dist(A, B), F = shape.faces.filter(q => kind(q) === 'PLANE' && q.edges.some(e => e.isSame(edge)));
  const tip = q => q.edges.some(e => e.geomType === 'LINE' && Math.abs(e.length - t) < 1e-3 && [0, 1].some(k => { const p = tup(e.pointAt(k)); return dist(p, A) < 1e-3 || dist(p, B) < 1e-3; })), thin = F.filter(tip).sort((a, b) => R.measureArea(a) - R.measureArea(b))[0], skin = F.find(q => q !== thin);
  if (!thin || !skin) throw Error('Eine lange Kante am Blechrand wählen.');
  const m = nrm(thin), n = nrm(skin), th = f.angle * RAD; if (!(f.angle > 0 && f.angle <= 150)) throw Error('Der Biegewinkel muss zwischen 0 und 150 Grad liegen.');
  const sb = (ri + t) * (f.angle <= 90 ? Math.tan(th / 2) : 1), leg = f.len - sb; if (!(leg > .05)) throw Error(`Die Lasche muss länger als ${sb.toFixed(1).replace('.', ',')} mm sein.`);
  const c = (q, w) => [q * Math.sin(w), ri - q * Math.cos(w)], u = [Math.cos(th), Math.sin(th)], pi = c(ri, th), po = c(ri + t, th), g1 = f.g1 || 0, g2 = f.g2 || 0; if (!(len - g1 - g2 > .1)) throw Error('Die Abstände lassen keine Lasche übrig.');
  const w = V.cross(m, n), sg = V.dot(V.add(B, A, -1), w) > 0 ? 1 : -1, o = V.add(sg > 0 ? A : B, w, sg > 0 ? g1 : g2);
  return R.draw([0, 0]).threePointsArcTo(pi, c(ri, th / 2)).lineTo([pi[0] + u[0] * leg, pi[1] + u[1] * leg]).lineTo([po[0] + u[0] * leg, po[1] + u[1] * leg]).lineTo(po).threePointsArcTo([0, -t], c(ri + t, th / 2)).close().sketchOnPlane(new R.Plane(o, m, w)).extrude(len - g1 - g2);
}
const key = e => { const c = tup(e.pointAt(.5)); return c.map(x => Math.round(x * 200)).join() + '|' + Math.round(e.length * 200); };
/** Kante mit einer Abbildung 3D→2D in DXF-taugliche Segmente wandeln. */
function flat2(e, map) {
  const P = k => map(tup(e.pointAt(k)));
  if (e.geomType === 'LINE') return { t: 'line', a: P(0), b: P(1) };
  if (e.geomType === 'CIRCLE') {
    const a = P(0), m = P(.5), b = P(1), full = Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6; if (full) { const o = [(a[0] + m[0]) / 2, (a[1] + m[1]) / 2]; return { t: 'circle', o, r: Math.hypot(a[0] - o[0], a[1] - o[1]) }; }
    const D = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1])), s = p => p[0] ** 2 + p[1] ** 2, o = [(s(a) * (m[1] - b[1]) + s(m) * (b[1] - a[1]) + s(b) * (a[1] - m[1])) / D, (s(a) * (b[0] - m[0]) + s(m) * (a[0] - b[0]) + s(b) * (m[0] - a[0])) / D], w = p => Math.atan2(p[1] - o[1], p[0] - o[0]), ccw = (m[0] - a[0]) * (b[1] - m[1]) - (m[1] - a[1]) * (b[0] - m[0]) > 0; return { t: 'arc', o, r: Math.hypot(a[0] - o[0], a[1] - o[1]), a0: ccw ? w(a) : w(b), a1: ccw ? w(b) : w(a) };
  }
  return { t: 'poly', pts: Array.from({ length: 33 }, (_, i) => P(i / 32)) };
}
const mapOf = ({ o3, u3, v3, o2, u2, v2 }) => p => { const q = V.add(p, o3, -1), a = V.dot(q, u3), b = V.dot(q, v3); return [o2[0] + u2[0] * a + v2[0] * b, o2[1] + u2[1] * a + v2[1] * b]; };
export function outline(face) { if (kind(face) !== 'PLANE') throw Error('Eine ebene Fläche wählen.'); const n = nrm(face), u3 = Math.abs(n[1]) > .9 ? V.norm(V.add([1, 0, 0], n, -n[0])) : V.norm(V.cross([0, 1, 0], n)), map = mapOf({ o3: tup(face.center), u3, v3: V.cross(n, u3), o2: [0, 0], u2: [1, 0], v2: [0, 1] }); return { segs: face.edges.map(e => flat2(e, map)), bends: [] }; }
export const boxOf = segs => { const P = segs.flatMap(s => s.t === 'line' ? [s.a, s.b] : s.t === 'poly' ? s.pts : s.t === 'circle' ? [[s.o[0] - s.r, s.o[1] - s.r], [s.o[0] + s.r, s.o[1] + s.r]] : Array.from({ length: 17 }, (_, i) => { let w = s.a1 - s.a0; while (w < 0) w += 2 * Math.PI; w = s.a0 + w * i / 16; return [s.o[0] + s.r * Math.cos(w), s.o[1] + s.r * Math.sin(w)]; })); return [0, 1].flatMap(k => [Math.min(...P.map(p => p[k])), Math.max(...P.map(p => p[k]))]); };
export function unfold(shape, sh) { const [a, b] = [0, 1].map(i => { try { return flatten(shape, sh, i); } catch (e) { if (!i) throw e; } }), up = u => u.bends.filter(x => x.up).length; return b && Math.abs(b.w * b.h - a.w * a.h) < 1 && b.bends.length === a.bends.length && up(b) > up(a) ? b : a; }
/** which: größte (0) oder zweitgrößte Fläche als Ausgangsseite. */
function flatten(shape, sh, which) {
  const t = sh?.t ?? 2 * vol(shape) / R.measureArea(shape), K = sh?.k ?? .44, F = shape.faces.map(f => ({ f, ty: kind(f), area: R.measureArea(f), E: f.edges.map(e => ({ e, k: key(e) })) }));
  const by = {}; F.forEach(q => q.E.forEach(e => (by[e.k] ||= []).push(q))); const base = F.filter(q => q.ty === 'PLANE').sort((a, b) => b.area - a.area)[which]; if (!base) throw Error('Kein ebenes Blech gefunden.');
  const n0 = nrm(base.f), u3 = perp(n0), segs = [], bends = [], done = new Set(), Q = [{ q: base, M: { o3: tup(base.f.center), u3, v3: V.cross(n0, u3), o2: [0, 0], u2: [1, 0], v2: [0, 1] } }];
  while (Q.length) {
    const { q, M, from } = Q.pop(); if (done.has(q)) continue; done.add(q); const map = mapOf(M), n = nrm(q.f), cen = tup(q.f.center);
    for (const { e, k } of q.E) {
      if (k === from) continue; const C = e.geomType === 'LINE' && by[k].find(x => x !== q && x.ty === 'CYLINDRE'), oth = C && C.E.filter(x => x.k !== k && x.e.geomType === 'LINE');
      const G = C && !done.has(C) && oth.map(x => [x, by[x.k].find(y => y !== C && y.ty === 'PLANE' && y !== q)]).find(x => x[1]); if (!G || G[1].area < e.length * t * .5 && G[1].E.length < 4) { segs.push(flat2(e, map)); continue; }
      done.add(C); const arc = C.E.find(x => x.e.geomType === 'CIRCLE')?.e; if (!arc) { segs.push(flat2(e, map)); continue; }
      const p = [0, .5, 1].map(x => tup(arc.pointAt(x))), s1 = V.add(p[1], p[0], -1), s2 = V.add(p[2], p[0], -1), nn = V.cross(s1, s2), o = V.add(p[0], V.add(V.cross(nn, s1).map(x => x * V.dot(s2, s2)), V.cross(s2, nn).map(x => x * V.dot(s1, s1))).map(x => x / (2 * V.dot(nn, nn)))), r = dist(o, p[0]);
      const g = G[1], gn = nrm(g.f), th = Math.acos(Math.max(-1, Math.min(1, V.dot(n, gn)))), E1 = tup(e.pointAt(.5)), E2 = tup(G[0].e.pointAt(.5)), inner = V.dot(V.add(o, E1, -1), n) > 0, ba = th * ((inner ? r : r - t) + K * t), d = V.norm(V.add(tup(e.pointAt(1)), tup(e.pointAt(0)), -1));
      const away = (c, p0, nn) => { const w = V.cross(nn, d), s = V.dot(V.add(c, p0, -1), w); return s < 0 ? w.map(x => -x) : w; }, out3 = away(cen, E1, n).map(x => -x), dir = v => { const a = map(E1), b = map(V.add(E1, v)); return [b[0] - a[0], b[1] - a[1]]; }, d2 = dir(d), v2 = dir(out3), a2 = map(V.add(E1, d, V.dot(V.add(E2, E1, -1), d)));
      const M2 = { o3: E2, u3: d, v3: away(tup(g.f.center), E2, gn), o2: [a2[0] + v2[0] * ba, a2[1] + v2[1] * ba], u2: d2, v2 }, a = map(tup(e.pointAt(0))), b = map(tup(e.pointAt(1)));
      for (const x of [a, b]) segs.push({ t: 'line', a: x, b: [x[0] + v2[0] * ba, x[1] + v2[1] * ba] }); bends.push({ a: [a[0] + v2[0] * ba / 2, a[1] + v2[1] * ba / 2], b: [b[0] + v2[0] * ba / 2, b[1] + v2[1] * ba / 2], ang: th / RAD, up: inner, r: inner ? r : r - t, ba });
      Q.push({ q: g, M: M2, from: G[0].k });
    }
  }
  if (!bends.length && !sh) throw Error('Keine Biegungen gefunden. Die Abwicklung geht nur bei Blechteilen.');
  const [x0, x1, y0, y1] = boxOf(segs); return { segs, bends, t, k: K, w: x1 - x0, h: y1 - y0 };
}

/* ---------- Rahmen aus Profilen ---------- */
export const PROFILES = { rect: 'Rechteckrohr', round: 'Rundrohr', bar: 'Vollprofil', angle: 'Winkelprofil' };
function prof(f) {
  const { w, h, s } = f; need(w, 'Die Breite'); if (f.prof !== 'round') need(h, 'Die Höhe'); if (f.prof !== 'bar') { need(s, 'Die Wandstärke'); if (s * 2 >= Math.min(w, f.prof === 'round' ? w : h)) throw Error('Die Wandstärke ist zu groß.'); }
  if (f.prof === 'round') return R.drawCircle(w / 2).cut(R.drawCircle(w / 2 - s)); if (f.prof === 'bar') return R.drawRectangle(w, h); if (f.prof === 'angle') return R.draw([-w / 2, -h / 2]).lineTo([w / 2, -h / 2]).lineTo([w / 2, -h / 2 + s]).lineTo([-w / 2 + s, -h / 2 + s]).lineTo([-w / 2 + s, h / 2]).lineTo([-w / 2, h / 2]).close();
  return R.drawRectangle(w, h).cut(R.drawRectangle(w - 2 * s, h - 2 * s));
}
/** lines: [{a, b, n}] in 3D; liefert Körper und Zuschnittliste. */
export function frame(lines, f) {
  if (!lines.length) throw Error('Die Skizzen enthalten keine Linien.'); if (lines.length > 60) throw Error('Höchstens 60 Rohre je Rahmen.');
  const name = f.prof === 'round' ? `Rundrohr Ø${f.w}×${f.s}` : `${PROFILES[f.prof]} ${f.w}×${f.h}${f.prof === 'bar' ? '' : '×' + f.s}`, size = Math.hypot(f.w, f.prof === 'round' ? f.w : f.h), big = size * 12, cuts = [];
  const same = (p, q) => dist(p, q) < 1e-3, solids = lines.map(l => {
    const d = V.norm(V.add(l.b, l.a, -1)), L = dist(l.a, l.b), ends = [[l.a, d], [l.b, d.map(x => -x)]].map(([p, e]) => { const O = lines.flatMap(k => k === l ? [] : same(k.a, p) ? [V.norm(V.add(k.b, k.a, -1))] : same(k.b, p) ? [V.norm(V.add(k.a, k.b, -1))] : []); if (O.length !== 1) return { p, e, ang: 0 }; const c = V.dot(e, O[0]); if (c < -.9999) return { p, e, ang: 0 }; if (c > .94) throw Error('Zwei Rohre treffen sich in einem zu spitzen Winkel.'); return { p, e, m: V.norm(V.add(e, O[0], -1)), ang: 90 - Math.acos(c) / RAD / 2, x: size * 2.2 }; });
    const o = V.add(l.a, d, -(ends[0].x || 0)), H = L + (ends[0].x || 0) + (ends[1].x || 0), x = V.norm(V.cross(l.n, d)); let s = prof(f).rotate(f.rot || 0, [0, 0]).sketchOnPlane(new R.Plane(o, x, d)).extrude(H);
    for (const e of ends) if (e.m) s = s.cut(R.drawRectangle(big, big).sketchOnPlane(new R.Plane(e.p, perp(e.m), e.m.map(q => -q))).extrude(big));
    const h = s.edges.flatMap(e => [0, 1].map(k => V.dot(V.add(tup(e.pointAt(k)), l.a, -1), d))); cuts.push({ name, len: Math.max(...h) - Math.min(...h), a: ends[0].ang, b: ends[1].ang }); return s;
  });
  return { solids, cuts };
}
