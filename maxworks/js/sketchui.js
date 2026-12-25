// Skizzeneditor: Werkzeuge, Fangen, Bemaßen, Beziehungen, 2D-Overlay.
import * as S from './sketch.js';
const { dist, addPt, addEnt, addCon, tryCon, isRound } = S;
const SYM = { H: '―', V: '|', par: '∥', perp: '⊥', eq: '=', tan: '◠', col: '⋯', mid: 'M', pol: '•', poc: '•', sym: '⇔', fix: '⏚' };
export const RELN = { H: 'Horizontal', V: 'Vertikal', par: 'Parallel', perp: 'Senkrecht', eq: 'Gleich', tan: 'Tangential', col: 'Kollinear', mid: 'Mittelpunkt', pol: 'Deckungsgleich (Linie)', poc: 'Deckungsgleich (Kreis)', sym: 'Symmetrisch', fix: 'Fixieren', merge: 'Verschmelzen', conc: 'Konzentrisch', dist: 'Abstand', dx: 'Horizontaler Abstand', dy: 'Vertikaler Abstand', pl: 'Abstand zur Linie', ang: 'Winkel', dia: 'Durchmesser', rad: 'Radius' };
export const HINT = {
  select: 'Elemente anklicken oder ziehen. Strg für Mehrfachauswahl.', line: 'Startpunkt klicken, dann weiter klicken. Doppelklick oder Esc beendet.', cline: 'Mittellinie: Start- und Endpunkt klicken.', rect: 'Zwei gegenüberliegende Ecken klicken.', crect: 'Mittelpunkt, dann eine Ecke klicken.',
  circle: 'Mittelpunkt, dann Radius klicken.', arc: 'Mittelpunkt, Startpunkt, Endpunkt klicken.', arc3: 'Startpunkt, Endpunkt, dann einen Punkt auf dem Bogen klicken.', poly: 'Mittelpunkt, dann eine Ecke klicken. Seitenzahl links einstellen.', slot: 'Beide Mittelpunkte, dann die Breite klicken.', point: 'Position klicken.',
  dim: 'Element(e) anklicken, dann die Maßposition klicken.', trim: 'Auf das Linienstück klicken, das weg soll.', spline: 'Punkte klicken. Doppelklick oder Esc beendet, ein Klick auf den ersten Punkt schließt die Kurve.', offset: 'Eine Kontur anklicken. Abstand und Richtung links einstellen.',
  sfillet: 'Eine Ecke zwischen zwei Linien klicken. Radius links einstellen.', convert: 'Modellkanten anklicken, um sie in die Skizze zu übernehmen.',
};
const fmt = v => (Math.round(v * 1000) / 1000).toString().replace('.', ',');

export class SketchEditor {
  /** host: {view, commit, changed, toast, ask, status} */
  constructor(host) { this.h = host; this.on = false; this.opt = { sides: 6, radius: 5, offset: 5, inward: false, constr: false }; }
  begin(sk, f) { this.sk = sk; this.f = f; this.on = true; this.sel = new Set(); this.hov = null; this.setTool('select'); this.refresh(); }
  end() { this.on = false; this.sk = null; }
  refresh() { this.info = S.analyse(this.sk); this.h.changed(); this.h.view.dirty = true; }
  setTool(t) { this.tool = t; this.st = null; this.cur = null; this.h.changed(); this.h.view.dirty = true; }
  commit() { S.cleanup(this.sk); this.refresh(); this.h.commit(); }
  P(p) { const f = this.f; return this.h.view.project([0, 1, 2].map(i => f.o[i] + f.x[i] * p[0] + f.y[i] * p[1])); }
  get px() { return this.h.view.mmpx; }

  /* ---- Treffer und Fangen ---- */
  hit(x, y, { pts = true, ents = true, dims = true, skip } = {}) {
    const s = this.sk;
    if (dims) for (const [id, r] of this.labels || []) if (x > r[0] && x < r[2] && y > r[1] && y < r[3]) return id;
    let b = 9, id = null;
    if (pts) for (const p in s.pts) if (p !== skip) { const q = this.P(s.pts[p]), d = Math.hypot(q[0] - x, q[1] - y); if (d < b) { b = d; id = p; } }
    if (id || !ents) return id;
    b = 7;
    for (const e in s.ents) { const L = S.poly(s, s.ents[e]).map(p => this.P(p)); for (let i = 1; i < L.length; i++) { const d = segD([x, y], L[i - 1], L[i]); if (d < b) { b = d; id = e; } } }
    return id;
  }
  snap(p, x, y, from) {
    const s = this.sk, id = this.hit(x, y, { ents: false, dims: false }); if (id) return { p: [...s.pts[id]], id };
    for (const e in s.ents) if (s.ents[e].t === 'line') { const l = s.ents[e], a = s.pts[l.a], b = s.pts[l.b], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q = this.P(m); if (Math.hypot(q[0] - x, q[1] - y) < 8) return { p: m, mid: e }; }
    let h, v; if (from) { const dx = Math.abs(p[0] - from[0]), dy = Math.abs(p[1] - from[1]); if (dy < dx * .05) { p = [p[0], from[1]]; h = true; } else if (dx < dy * .05) { p = [from[0], p[1]]; v = true; } }
    const e = this.hit(x, y, { pts: false, dims: false });
    if (e && !['point', 'spline'].includes(s.ents[e].t)) {
      const g = s.ents[e]; let q;
      if (g.t === 'line') { const a = s.pts[g.a], d = S.sub(s.pts[g.b], a), k = d[0] ** 2 + d[1] ** 2, t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / k; q = [a[0] + d[0] * t, a[1] + d[1] * t]; if (h && Math.abs(d[1]) > 1e-9) q = [a[0] + d[0] * (p[1] - a[1]) / d[1], p[1]]; if (v && Math.abs(d[0]) > 1e-9) q = [p[0], a[1] + d[1] * (p[0] - a[0]) / d[0]]; }
      else { const o = s.pts[g.o], a = S.angOf(o, p), r = S.rOf(s, g); q = [o[0] + r * Math.cos(a), o[1] + r * Math.sin(a)]; h = v = false; }
      return { p: q, on: e, h, v };
    }
    // An vorhandenen Punkten ausrichten (nur Hilfslinie, keine Beziehung)
    let gx, gy; for (const k in s.pts) { const q = s.pts[k]; if (!h && !gy && Math.abs(q[1] - p[1]) < 5 * this.px) gy = q; if (!v && !gx && Math.abs(q[0] - p[0]) < 5 * this.px) gx = q; }
    if (gx && !h) p = [gx[0], p[1]]; if (gy && !v) p = [p[0], gy[1]];
    if (h && gx) p = [gx[0], p[1]]; if (v && gy) p = [p[0], gy[1]];
    return { p, h, v, gx, gy };
  }
  pt(sn) {
    if (sn.id && this.sk.pts[sn.id]) return sn.id;
    const id = addPt(this.sk, ...sn.p);
    if (sn.mid) addCon(this.sk, { t: 'mid', p: [id], e: [sn.mid] }); else if (sn.on) addCon(this.sk, { t: this.sk.ents[sn.on].t === 'line' ? 'pol' : 'poc', p: [id], e: [sn.on] });
    return id;
  }
  auto(c) { tryCon(this.sk, c); }
  ent(e) { if (this.opt.constr) e.c = true; return addEnt(this.sk, e); }

  /* ---- Maus ---- */
  xy(ev) { return this.h.view.onPlane(ev.x, ev.y, this.f); }
  down(ev) {
    this.dn = [ev.x, ev.y]; const p = this.xy(ev); if (!p) return;
    if (this.tool !== 'select') { const had = !!this.st; this.click(ev, p); this.fresh = !had && !!this.st; return; }
    const id = this.hit(ev.x, ev.y);
    if (!id) { if (!ev.ctrl) this.sel.clear(); this.boxSel = [ev.x, ev.y, ev.x, ev.y]; this.h.changed(); return; }
    if (ev.ctrl) this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); else if (!this.sel.has(id)) this.sel = new Set([id]);
    if (!ev.ctrl && id !== 'O') this.drag = { id, p, snap: JSON.stringify(this.sk), moved: false };
    this.h.changed(); this.h.view.dirty = true;
  }
  move(ev) {
    const p = this.xy(ev); if (!p) return; this.h.view.dirty = true; this.mouse = p; this.h.status(p);
    if (this.boxSel) { this.boxSel[2] = ev.x; this.boxSel[3] = ev.y; return; }
    if (this.drag) return this.dragTo(p, ev);
    if (this.tool === 'select' || this.tool === 'trim' || this.tool === 'dim' || this.tool === 'offset') { const no = this.tool === 'trim' || this.tool === 'offset'; this.hov = this.hit(ev.x, ev.y, { pts: !no, dims: !no }); }
    else if (this.tool === 'sfillet') this.hov = this.hit(ev.x, ev.y, { ents: false, dims: false });
    else if (this.tool === 'convert') { this.hov = null; this.h.hoverEdge(ev); }
    else {
      this.hov = null; const L = this.st?.pts, from = L && ['line', 'cline', 'slot'].includes(this.tool) && L.length === 1 ? L[0].p : null; this.cur = this.snap(p, ev.x, ev.y, from);
      if (this.tool === 'arc' && L?.length === 2) { const a = S.angOf(L[0].p, this.cur.p); this.st.w = (this.st.w || 0) + Math.atan2(Math.sin(a - (this.st.a ?? S.angOf(L[0].p, L[1].p))), Math.cos(a - (this.st.a ?? S.angOf(L[0].p, L[1].p)))); this.st.a = a; if (Math.abs(this.st.w) > S.TAU) this.st.w %= S.TAU; }
    }
  }
  up(ev) {
    if (this.boxSel) {
      const [a, b, c, d] = this.boxSel, X = [Math.min(a, c), Math.max(a, c)], Y = [Math.min(b, d), Math.max(b, d)]; this.boxSel = null;
      if (X[1] - X[0] > 4) for (const e in this.sk.ents) { const g = this.sk.ents[e], L = g.t === 'point' ? [this.sk.pts[g.a]] : S.poly(this.sk, g); if (L.every(p => { const q = this.P(p); return q[0] > X[0] && q[0] < X[1] && q[1] > Y[0] && q[1] < Y[1]; })) this.sel.add(e); }
      this.h.changed(); this.h.view.dirty = true; return;
    }
    if (this.drag) {
      const d = this.drag; this.drag = null; if (!d.moved) return;
      if (this.sk.pts[d.id]) { const o = this.hit(ev.x, ev.y, { ents: false, dims: false, skip: d.id }); if (o && !this.linked(o, d.id)) { const b = JSON.stringify(this.sk); S.mergePts(this.sk, o, d.id); if (!S.solve(this.sk)) Object.assign(this.sk, JSON.parse(b)); this.sel.clear(); } }
      return this.commit();
    }
    // Klicken-Ziehen-Loslassen wie zwei Klicks behandeln
    if (this.st && this.fresh && this.tool !== 'dim' && Math.hypot(ev.x - this.dn[0], ev.y - this.dn[1]) > 10) { const p = this.xy(ev); if (p) this.click(ev, p); }
    this.fresh = false;
  }
  linked(a, b) { return Object.values(this.sk.ents).some(e => { const p = S.ptsOf(e); return p.includes(a) && p.includes(b); }); }
  dragTo(p, ev) {
    const d = this.drag; if (!d.moved && Math.hypot(ev.x - this.dn[0], ev.y - this.dn[1]) < 4) return; d.moved = true;
    const last = JSON.stringify(this.sk), base = JSON.parse(d.snap), dx = p[0] - d.p[0], dy = p[1] - d.p[1], c = this.sk.cons.find(c => c.id === d.id);
    if (c) { const b = base.cons.find(q => q.id === d.id); c.pos = [b.pos[0] + dx, b.pos[1] + dy]; return; }
    for (const k in base.pts) this.sk.pts[k] = base.pts[k]; for (const k in base.ents) if (base.ents[k].r) this.sk.ents[k].r = base.ents[k].r;
    const e = this.sk.ents[d.id]; let hold;
    if (e?.t === 'circle') { e.r = Math.max(.01, dist(p, this.sk.pts[e.o])); hold = [d.id]; }
    else { hold = (e ? S.ptsOf(e) : [d.id]).filter(k => k !== 'O'); hold.forEach(k => { const q = this.sk.pts[k]; this.sk.pts[k] = [q[0] + dx, q[1] + dy]; }); }
    if (!S.solve(this.sk, hold)) { const b = JSON.parse(last); this.sk.pts = b.pts; this.sk.ents = b.ents; }
    this.info = S.analyse(this.sk);
  }
  click(ev, p) {
    const s = this.sk, t = this.tool;
    if (t === 'trim') { const e = this.hit(ev.x, ev.y, { pts: false, dims: false }); if (e) { S.trim(s, e, p); this.hov = null; this.commit(); } return; }
    if (t === 'sfillet') { const id = this.hit(ev.x, ev.y, { ents: false, dims: false }); if (id) { const e = S.filletCorner(s, id, this.opt.radius); if (e) this.h.toast(e); else this.commit(); } return; }
    if (t === 'offset') { const e = this.hit(ev.x, ev.y, { pts: false, dims: false }); if (e) { const r = S.offsetEnt(s, e, this.opt.inward ? -this.opt.offset : this.opt.offset); if (r) { S.cleanup(s); this.h.toast(r); this.refresh(); } else this.commit(); } return; }
    if (t === 'convert') return this.convert(ev);
    if (t === 'dim') return this.dimClick(ev, p);
    const L = this.st?.pts || [], from = ['line', 'cline', 'slot'].includes(t) && L.length === 1 ? L[0].p : null, sn = this.snap(p, ev.x, ev.y, from);
    if (t === 'spline' && L.length > 2) { const q = this.P(L[0].p); if (Math.hypot(q[0] - ev.x, q[1] - ev.y) < 9) return this.endSpline(true); }
    if (L.length && dist(L.at(-1).p, sn.p) < 1e-6) return;
    L.push(sn); this.st ||= {}; this.st.pts = L; const n = L.length, two = n === 2;
    if (t === 'point') { addEnt(s, { t: 'point', a: this.pt(sn) }); this.st = null; return this.commit(); }
    if ((t === 'line' || t === 'cline') && two) {
      const a = this.pt(L[0]), b = this.pt(sn), e = this.ent({ t: 'line', a, b, ...(t === 'cline' && { c: true }) });
      if (sn.h) this.auto({ t: 'H', e: [e] }); if (sn.v) this.auto({ t: 'V', e: [e] });
      this.st = t === 'cline' || sn.id ? null : { pts: [{ p: s.pts[b], id: b }] }; return this.commit();
    }
    if (t === 'rect' && two) {
      const [a, b] = [L[0].p, sn.p]; if (Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6) return void L.pop();
      this.box([this.pt(L[0]), addPt(s, b[0], a[1]), this.pt(sn), addPt(s, a[0], b[1])]); this.st = null; return this.commit();
    }
    if (t === 'crect' && two) {
      const o = L[0].p, w = sn.p[0] - o[0], h = sn.p[1] - o[1]; if (Math.abs(w) < 1e-6 || Math.abs(h) < 1e-6) return void L.pop();
      const c = this.pt(L[0]), q = [addPt(s, o[0] - w, o[1] - h), addPt(s, o[0] + w, o[1] - h), this.pt(sn), addPt(s, o[0] - w, o[1] + h)]; this.box(q);
      this.auto({ t: 'mid', p: [c], e: [addEnt(s, { t: 'line', a: q[0], b: q[2], c: true })] }); this.st = null; return this.commit();
    }
    if (t === 'circle' && two) { const e = this.ent({ t: 'circle', o: this.pt(L[0]), r: dist(L[0].p, sn.p) }); if (sn.id) this.auto({ t: 'poc', p: [sn.id], e: [e] }); this.st = null; return this.commit(); }
    if (t === 'arc' && n === 3) {
      const r = dist(L[0].p, L[1].p), a = S.angOf(L[0].p, sn.p), cw = this.st.w < 0, o = this.pt(L[0]), A = this.pt(L[1]);
      const B = sn.id && Math.abs(dist(sn.p, L[0].p) - r) < 1e-3 ? sn.id : addPt(s, L[0].p[0] + r * Math.cos(a), L[0].p[1] + r * Math.sin(a)); this.ent({ t: 'arc', o, a: cw ? B : A, b: cw ? A : B }); this.st = null; return this.commit();
    }
    if (t === 'arc3' && n === 3) { const c = circ(L[0].p, L[1].p, sn.p); if (!c) return void L.pop(); const a = this.pt(L[0]), b = this.pt(L[1]), o = addPt(s, ...c), g = { t: 'arc', o, a, b }; if (!S.onArc(s, g, sn.p)) { g.a = b; g.b = a; } this.ent(g); this.st = null; return this.commit(); }
    if (t === 'poly' && two) {
      const N = this.opt.sides, o = this.pt(L[0]), r = dist(L[0].p, sn.p), a0 = S.angOf(L[0].p, sn.p), q = []; for (let i = 0; i < N; i++) q.push(i ? addPt(s, L[0].p[0] + r * Math.cos(a0 + S.TAU * i / N), L[0].p[1] + r * Math.sin(a0 + S.TAU * i / N)) : this.pt(sn));
      const l = q.map((a, i) => this.ent({ t: 'line', a, b: q[(i + 1) % N] })), c = addEnt(s, { t: 'circle', o, r, c: true }); q.forEach(p => addCon(s, { t: 'poc', p: [p], e: [c] })); l.slice(1).forEach(e => addCon(s, { t: 'eq', e: [l[0], e] })); S.solve(s); this.st = null; return this.commit();
    }
    if (t === 'slot' && n === 3) {
      const [a, b] = [L[0].p, L[1].p], d = dist(a, b), u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], r = Math.abs(u[0] * (sn.p[1] - a[1]) - u[1] * (sn.p[0] - a[0])); if (r < 1e-6) return void L.pop();
      const m = [-u[1] * r, u[0] * r], A = this.pt(L[0]), B = this.pt(L[1]), q = [[a, 1], [a, -1], [b, -1], [b, 1]].map(([c, k]) => addPt(s, c[0] + m[0] * k, c[1] + m[1] * k));
      const e1 = this.ent({ t: 'arc', o: A, a: q[0], b: q[1] }), l1 = this.ent({ t: 'line', a: q[1], b: q[2] }), e2 = this.ent({ t: 'arc', o: B, a: q[2], b: q[3] }), l2 = this.ent({ t: 'line', a: q[3], b: q[0] }), ax = addEnt(s, { t: 'line', a: A, b: B, c: true });
      [[l1, e1], [l1, e2], [l2, e1], [l2, e2]].forEach(e => addCon(s, { t: 'tan', e })); this.auto({ t: 'eq', e: [e1, e2] }); if (L[1].h) this.auto({ t: 'H', e: [ax] }); if (L[1].v) this.auto({ t: 'V', e: [ax] }); this.st = null; return this.commit();
    }
    this.h.view.dirty = true;
  }
  endSpline(closed) {
    const L = this.st?.pts || []; this.st = null; if (L.length < 2) { this.h.view.dirty = true; return; }
    const p = L.map(x => this.pt(x)); this.ent({ t: 'spline', a: p[0], m: p.slice(1, closed ? undefined : -1), b: closed ? p[0] : p.at(-1) }); this.commit();
  }
  box(q) { q.map((a, i) => this.ent({ t: 'line', a, b: q[(i + 1) % 4] })).forEach((e, i) => this.auto({ t: i % 2 ? 'V' : 'H', e: [e] })); }
  dbl(ev) {
    if (this.tool === 'spline') return this.endSpline();
    if (this.tool === 'line') { this.st = null; this.h.view.dirty = true; return; }
    const id = this.hit(ev.x, ev.y), c = this.sk.cons.find(c => c.id === id); if (c) { this.drag = null; this.editDim(c); }
  }
  esc() { if (this.tool === 'spline' && this.st?.pts.length > 1) return this.endSpline(); if (this.st) { this.st = null; S.cleanup(this.sk); this.h.view.dirty = true; } else if (this.tool !== 'select') this.setTool('select'); else { this.sel.clear(); this.h.changed(); this.h.view.dirty = true; } }
  del() {
    const s = this.sk; if (!this.sel.size) return;
    for (const id of this.sel) { delete s.ents[id]; s.cons = s.cons.filter(c => c.id !== id); if (s.pts[id] && id !== 'O') for (const e in s.ents) if (S.ptsOf(s.ents[e]).includes(id)) delete s.ents[e]; }
    this.sel.clear(); this.hov = null; this.commit();
  }
  toggleConstr() { const l = [...this.sel].map(i => this.sk.ents[i]).filter(Boolean); if (!l.length) { this.opt.constr = !this.opt.constr; return this.h.changed(); } l.forEach(e => { if (e.c) delete e.c; else e.c = true; }); this.commit(); }
  convert(ev) {
    const e = this.h.edgeAt(ev); if (!e) return; const s = this.sk, f = this.f, D = (a, b) => a.reduce((t, x, i) => t + x * b[i], 0), P2 = q => { const d = q.map((x, i) => x - f.o[i]); return [D(d, f.x), D(d, f.y)]; };
    const fix = p => { const k = Object.keys(s.pts).find(k => dist(s.pts[k], p) < 1e-5); if (k) return k; const n = addPt(s, ...p); addCon(s, { t: 'fix', p: [n], at: [...p] }); return n; }, a = P2(e.a), b = P2(e.b);
    if (e.type === 'LINE' && dist(a, b) > 1e-6) this.ent({ t: 'line', a: fix(a), b: fix(b) });
    else if (e.type === 'CIRCLE' && Math.abs(D(e.n, f.n)) > .999) {
      const o = P2(e.o);
      if (dist(a, b) < 1e-5) addCon(s, { t: 'dia', e: [this.ent({ t: 'circle', o: fix(o), r: e.r })], v: +(2 * e.r).toFixed(6), pos: [o[0] + e.r * 1.2, o[1] + e.r * 1.2] });
      else { const g = { t: 'arc', o: fix(o), a: fix(a), b: fix(b) }; if (!S.onArc(s, g, P2(e.c))) [g.a, g.b] = [g.b, g.a]; this.ent(g); }
    } else return this.h.toast('Nur gerade Kanten und Kreise parallel zur Skizzenebene lassen sich übernehmen.');
    this.commit();
  }
  mirror() {
    const s = this.sk, ids = [...this.sel].filter(i => s.ents[i]), ax = ids.find(i => s.ents[i].t === 'line' && s.ents[i].c), rest = ids.filter(i => i !== ax);
    if (!ax || !rest.length) return this.h.toast('Elemente und eine Mittellinie auswählen (Strg), dann Spiegeln.');
    const A = s.pts[s.ents[ax].a], d = S.sub(s.pts[s.ents[ax].b], A), k = d[0] ** 2 + d[1] ** 2, map = {};
    const M = id => map[id] ||= (() => { const q = S.sub(s.pts[id], A), t = (q[0] * d[0] + q[1] * d[1]) / k, m = [2 * (A[0] + d[0] * t) - s.pts[id][0], 2 * (A[1] + d[1] * t) - s.pts[id][1]]; if (dist(m, s.pts[id]) < 1e-5) return id; const n = addPt(s, ...m); addCon(s, { t: 'sym', p: [id, n], e: [ax] }); return n; })();
    for (const i of rest) { const e = s.ents[i], n = { ...e }; for (const q of ['a', 'b', 'o']) if (e[q]) n[q] = M(e[q]); if (e.m) n.m = e.m.map(M); if (e.t === 'arc') [n.a, n.b] = [n.b, n.a]; if (e.t === 'line' && n.a === e.a && n.b === e.b) continue; const id = addEnt(s, n); if (e.t === 'circle') addCon(s, { t: 'eq', e: [i, id] }); }
    S.solve(s); this.commit();
  }

  /* ---- Bemaßung ---- */
  dimFor(p) {
    const [a, b] = this.st.ids, s = this.sk, E = s.ents, isP = x => !!s.pts[x], ln = x => E[x]?.t === 'line'; let c;
    const pp = (a, b) => { const A = s.pts[a], B = s.pts[b], x = [Math.min(A[0], B[0]), Math.max(A[0], B[0])], y = [Math.min(A[1], B[1]), Math.max(A[1], B[1])]; if (x[1] - x[0] < 1e-6 || y[1] - y[0] < 1e-6) return 'dist'; const ix = p[0] > x[0] && p[0] < x[1], iy = p[1] > y[0] && p[1] < y[1]; return ix && !iy ? 'dx' : iy && !ix ? 'dy' : 'dist'; };
    if (!b) { if (ln(a)) c = { t: pp(E[a].a, E[a].b), p: [E[a].a, E[a].b] }; else if (E[a] && isRound(E[a])) c = { t: E[a].t === 'arc' ? 'rad' : 'dia', e: [a] }; else return null; }
    else {
      const q = [a, b].map(x => E[x] && isRound(E[x]) ? E[x].o : x);
      if (isP(q[0]) && isP(q[1])) c = q[0] === q[1] ? null : { t: pp(...q), p: q };
      else if (ln(q[0]) && ln(q[1])) { const x = S.lineX(s, E[q[0]], E[q[1]]), u = S.sub(s.pts[E[q[0]].b], s.pts[E[q[0]].a]), v = S.sub(s.pts[E[q[1]].b], s.pts[E[q[1]].a]); c = x && Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-3 * Math.hypot(...u) * Math.hypot(...v) ? { t: 'ang', e: q } : { t: 'pl', p: [E[q[1]].a], e: [q[0]] }; }
      else { const l = ln(q[0]) ? q[0] : q[1], k = l === q[0] ? q[1] : q[0]; c = { t: 'pl', p: [k], e: [l] }; }
    }
    if (!c) return null; S.initDim(s, c); c.pos = [...p]; return c;
  }
  dimClick(ev, p) {
    const id = this.hit(ev.x, ev.y), s = this.sk, con = s.cons.find(c => c.id === id);
    if (con && !this.st) return this.editDim(con);
    if (id && !con && !(this.st?.ids.includes(id)) && (this.st?.ids.length || 0) < 2 && !['point', 'spline'].includes(s.ents[id]?.t)) { this.st ||= { ids: [] }; this.st.ids.push(id); this.h.view.dirty = true; return; }
    if (!this.st) return; const c = this.dimFor(p); if (!c) { this.st = null; return; }
    const err = tryCon(s, c); this.st = null;
    if (err) { this.refresh(); return this.h.toast('Dieses Maß würde die Skizze überdefinieren.'); }
    this.commit(); this.editDim(s.cons.at(-1));
  }
  editDim(c) { const q = this.P(c.pos); this.h.ask(q[0], q[1], RELN[c.t], c.x ?? c.v, (v, x) => this.setDim(c.id, v, x)); }
  setDim(id, v, x) {
    const s = this.sk, c = s.cons.find(c => c.id === id); if (!c) return;
    if (!(v > 0) && !(v === 0 && ['dx', 'dy', 'pl'].includes(c.t))) return this.h.toast('Das Maß muss größer als 0 sein.');
    if (!S.setDims(s, [[id, v]])) { this.refresh(); return this.h.toast('Mit diesem Wert lässt sich die Skizze nicht lösen.'); }
    if (x) c.x = x; else delete c.x;
    this.commit();
  }

  /* ---- Beziehungen ---- */
  relations() {
    const s = this.sk, ids = [...this.sel], P = ids.filter(i => s.pts[i]), L = ids.filter(i => s.ents[i]?.t === 'line'), C = ids.filter(i => s.ents[i] && isRound(s.ents[i])), n = P.length + L.length + C.length, r = [];
    if (n !== ids.length || !n) return r;
    if (L.length && L.length === n) { r.push('H', 'V'); if (n > 1) r.push('par', 'perp', 'eq', 'col'); }
    if (P.length === 2 && n === 2) r.push('merge', 'H', 'V'); if (C.length > 1 && C.length === n) r.push('eq', 'conc'); if (C.length === 2 && n === 2) r.push('tan');
    if (n === 2 && L.length === 1 && C.length === 1) r.push('tan'); if (n === 2 && P.length === 1 && L.length === 1) r.push('mid', 'pol'); if (n === 2 && P.length === 1 && C.length === 1) r.push('poc', 'conc'); if (n === 3 && P.length === 2 && L.length === 1) r.push('sym');
    r.push('fix'); return r;
  }
  relate(t) {
    const s = this.sk, ids = [...this.sel], P = ids.filter(i => s.pts[i]), E = ids.filter(i => s.ents[i]), L = E.filter(i => s.ents[i].t === 'line'), C = E.filter(i => s.ents[i].t !== 'line'), back = JSON.stringify(s), list = [];
    if (t === 'merge' || t === 'conc') { const q = t === 'merge' ? P : [...P, ...C.map(i => s.ents[i].o)]; for (const p of q.slice(1)) if (p !== q[0]) S.mergePts(s, q[0], p); if (!S.solve(s)) { Object.assign(s, JSON.parse(back)); return this.h.toast('Diese Beziehung widerspricht der Skizze.'); } this.sel.clear(); return this.commit(); }
    if (t === 'H' || t === 'V') L.length ? L.forEach(e => list.push({ t, e: [e] })) : list.push({ t, p: P });
    else if (t === 'fix') new Set([...P, ...E.flatMap(i => S.ptsOf(s.ents[i]))]).forEach(p => p !== 'O' && list.push({ t, p: [p], at: [...s.pts[p]] }));
    else if (t === 'tan') { const c = { t, e: L.length ? [L[0], C[0]] : C }; if (!L.length) { const [a, b] = C.map(i => s.ents[i]), d = dist(s.pts[a.o], s.pts[b.o]); c.inn = d < Math.max(S.rOf(s, a), S.rOf(s, b)); } list.push(c); }
    else if (['mid', 'pol'].includes(t)) list.push({ t, p: P, e: L }); else if (t === 'poc') list.push({ t, p: P, e: C }); else if (t === 'sym') list.push({ t, p: P, e: L });
    else E.slice(1).forEach(e => list.push({ t, e: [E[0], e] }));
    let ok = 0, last; for (const c of list) { const r = tryCon(s, c); if (r) last = r; else ok++; }
    if (!ok) { this.refresh(); return this.h.toast(last === 'conflict' ? 'Diese Beziehung widerspricht der Skizze.' : 'Diese Beziehung ist bereits erfüllt.'); } this.commit();
  }
  consOf() { return this.sk.cons.filter(c => !S.isDim(c) && (!this.sel.size || [...(c.e || []), ...(c.p || [])].some(i => this.sel.has(i) || [...this.sel].some(q => this.sk.ents[q] && S.ptsOf(this.sk.ents[q]).includes(i))))); }
  dropCon(id) { this.sk.cons = this.sk.cons.filter(c => c.id !== id); this.commit(); }

  /* ---- Zeichnen ---- */
  draw(g, C) {
    const s = this.sk, P = p => this.P(p); this.labels = [];
    const line = (L, col, w, dash) => { g.beginPath(); L.forEach((p, i) => { const q = P(p); i ? g.lineTo(...q) : g.moveTo(...q); }); g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); };
    const dot = (p, col, r = 3) => { const q = P(p); g.fillStyle = col; g.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r); };
    const O = P([0, 0]), X = P([1, 0]), Y = P([0, 1]); for (const [a, c] of [[X, '#d63a2f'], [Y, '#2b9a3e']]) { const d = [a[0] - O[0], a[1] - O[1]], l = Math.hypot(...d); if (l > 1e-6) { const e = [O[0] + d[0] / l * 34, O[1] + d[1] / l * 34]; g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(...O); g.lineTo(...e); g.stroke(); } }
    try { g.beginPath(); for (const l of S.profile(s)) { l.pts.forEach((p, i) => i ? g.lineTo(...P(p)) : g.moveTo(...P(p))); g.closePath(); } g.fillStyle = C.fill; g.fill('evenodd'); } catch { /* noch nicht geschlossen */ }
    for (const id in s.ents) { const e = s.ents[id], on = this.sel.has(id) || this.st?.ids?.includes(id), hv = this.hov === id; if (e.t === 'point') { dot(s.pts[e.a], on ? C.sel : C.under, 4); continue; } line(S.poly(s, e), hv && this.tool === 'trim' ? C.err : on ? C.sel : hv ? C.hov : this.info.def.has(id) ? C.def : C.under, on || hv ? 3 : e.c ? 1.3 : 2, e.c ? [9, 4, 2, 4] : null); }
    for (const id in s.pts) { const on = this.sel.has(id) || this.st?.ids?.includes(id), hv = this.hov === id; dot(s.pts[id], on ? C.sel : hv ? C.hov : id === 'O' ? '#d63a2f' : this.info.def.has(id) ? C.def : C.under, on || hv ? 5 : 3); }
    // Beziehungssymbole
    const cnt = {}; g.font = '600 11px "Segoe UI",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const c of s.cons) if (!S.isDim(c)) for (const id of (['mid', 'pol', 'poc', 'fix', 'sym'].includes(c.t) || !c.e ? c.p : c.e)) {
      const e = s.ents[id], a = e ? P(e.t === 'line' ? s.pts[e.a] : S.poly(s, e)[Math.min(20, S.poly(s, e).length - 1)]) : P(s.pts[id]), b = e?.t === 'line' ? P(s.pts[e.b]) : a, k = cnt[id] = (cnt[id] || 0) + 1, q = e?.t === 'line' ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a, x = q[0] + 13 * k, y = q[1] + 13;
      const m = this.sel.has(id); g.fillStyle = m ? C.sel : C.rel; g.fillRect(x - 6.5, y - 6.5, 13, 13); g.fillStyle = '#fff'; g.fillText(SYM[c.t] || '?', x, y + .5);
    }
    for (const c of s.cons) if (S.isDim(c)) this.drawDim(g, c, this.sel.has(c.id) ? C.sel : this.hov === c.id ? C.hov : C.dim, C);
    this.drawGhost(g, line, dot, C);
    if (this.boxSel) { const [a, b, c, d] = this.boxSel; g.fillStyle = 'rgba(47,125,246,.12)'; g.strokeStyle = C.sel; g.lineWidth = 1; g.fillRect(a, b, c - a, d - b); g.strokeRect(a, b, c - a, d - b); }
  }
  drawGhost(g, line, dot, C) {
    if (this.tool === 'dim' && this.st && this.mouse) { const c = this.dimFor(this.mouse); if (c) this.drawDim(g, c, C.hov, C, true); return; }
    const c = this.cur, L = this.st?.pts || []; if (!c || ['select', 'trim', 'dim', 'sfillet', 'convert', 'offset'].includes(this.tool)) return;
    const p = c.p, col = C.hov, a = L[0]?.p, b = L[1]?.p, t = this.tool, n = L.length, arc = (o, r, s, w) => { const q = []; for (let i = 0; i <= 48; i++) q.push([o[0] + r * Math.cos(s + w * i / 48), o[1] + r * Math.sin(s + w * i / 48)]); return q; }; let txt = '';
    if (c.gx) line([c.gx, p], C.guide, 1, [3, 4]); if (c.gy) line([c.gy, p], C.guide, 1, [3, 4]);
    if (t === 'spline' && n) { const q = [...L.map(x => x.p), p].filter((x, i, A) => !i || dist(x, A[i - 1]) > 1e-6); if (q.length > 1) line(S.bezPoly(q[0], S.bezier(q)), col, 2); L.forEach(x => dot(x.p, col)); }
    else if (n === 1) {
      const d = dist(a, p); txt = fmt(d);
      if (t === 'rect') { line([a, [p[0], a[1]], p, [a[0], p[1]], a], col, 2); txt = fmt(Math.abs(p[0] - a[0])) + ' × ' + fmt(Math.abs(p[1] - a[1])); }
      else if (t === 'crect') { const m = [2 * a[0] - p[0], 2 * a[1] - p[1]]; line([m, [p[0], m[1]], p, [m[0], p[1]], m], col, 2); txt = fmt(2 * Math.abs(p[0] - a[0])) + ' × ' + fmt(2 * Math.abs(p[1] - a[1])); }
      else if (t === 'circle') { line(arc(a, d, 0, S.TAU), col, 2); txt = 'Ø ' + fmt(2 * d); }
      else if (t === 'poly') { const q = [], N = this.opt.sides, a0 = S.angOf(a, p); for (let i = 0; i <= N; i++) q.push([a[0] + d * Math.cos(a0 + S.TAU * i / N), a[1] + d * Math.sin(a0 + S.TAU * i / N)]); line(q, col, 2); }
      else { line([a, p], col, 2, t === 'line' ? null : [6, 4]); if (t === 'line') { let w = S.angOf(a, p) * 180 / Math.PI; txt += '  ' + fmt(Math.round(w * 10) / 10) + '°'; } }
    } else if (n === 2) {
      if (t === 'arc') line(arc(a, dist(a, b), S.angOf(a, b), this.st.w || 0), col, 2);
      if (t === 'arc3') { const o = circ(a, b, p); if (o) { const A = S.angOf(o, a), m = x => ((x % S.TAU) + S.TAU) % S.TAU, w = m(S.angOf(o, b) - A), k = m(S.angOf(o, p) - A); line(arc(o, dist(o, a), A, k < w ? w : w - S.TAU), col, 2); txt = 'R ' + fmt(dist(o, a)); } }
      if (t === 'slot') { const d = dist(a, b), u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], r = Math.abs(u[0] * (p[1] - a[1]) - u[1] * (p[0] - a[0])), w = S.angOf(a, b) + Math.PI / 2; const q = [...arc(a, r, w, Math.PI), ...arc(b, r, w + Math.PI, Math.PI)]; line([...q, q[0]], col, 2); txt = 'R ' + fmt(r); }
    }
    dot(p, c.id || c.mid || c.on ? C.sel : col, c.id ? 5 : 3.5); const q = this.P(p), tag = [c.h && '― H', c.v && '| V', c.mid && 'Mitte', c.id && 'Punkt', c.on && 'auf Kurve'].filter(Boolean).join(' '), out = [txt, tag].filter(Boolean).join('   ');
    if (out) { g.font = '500 13px "Segoe UI",system-ui,sans-serif'; g.textAlign = 'left'; const w = g.measureText(out).width; g.fillStyle = C.tip; g.fillRect(q[0] + 16, q[1] + 14, w + 14, 22); g.fillStyle = C.tipInk; g.fillText(out, q[0] + 23, q[1] + 25.5); }
  }
  drawDim(g, c, col, C, ghost) {
    const s = this.sk, P = p => this.P(p), E = s.ents, pos = c.pos; g.strokeStyle = g.fillStyle = col; g.lineWidth = 1;
    const seg = (a, b) => { const p = P(a), q = P(b); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); };
    const arrow = (at, from) => { const a = P(at), b = P(from), w = Math.atan2(b[1] - a[1], b[0] - a[0]); g.beginPath(); g.moveTo(...a); g.lineTo(a[0] + 10 * Math.cos(w + .2), a[1] + 10 * Math.sin(w + .2)); g.lineTo(a[0] + 10 * Math.cos(w - .2), a[1] + 10 * Math.sin(w - .2)); g.fill(); };
    let pre = '', suf = '';
    if (['dist', 'dx', 'dy', 'pl'].includes(c.t)) {
      let a, b, u;
      if (c.t === 'pl') { b = s.pts[c.p[0]]; const l = E[c.e[0]], A = s.pts[l.a], d = S.sub(s.pts[l.b], A), k = d[0] ** 2 + d[1] ** 2, t = ((b[0] - A[0]) * d[0] + (b[1] - A[1]) * d[1]) / k; a = [A[0] + d[0] * t, A[1] + d[1] * t]; } else [a, b] = c.p.map(i => s.pts[i]);
      const d = S.sub(b, a), l = Math.hypot(...d) || 1; u = c.t === 'dx' ? [1, 0] : c.t === 'dy' ? [0, 1] : [d[0] / l, d[1] / l];
      const v = [-u[1], u[0]], pr = p => { const k = (pos[0] - p[0]) * v[0] + (pos[1] - p[1]) * v[1]; return [p[0] + v[0] * k, p[1] + v[1] * k]; }, A = pr(a), B = pr(b), tA = (pos[0] - A[0]) * u[0] + (pos[1] - A[1]) * u[1], tB = (B[0] - A[0]) * u[0] + (B[1] - A[1]) * u[1];
      seg(a, A); seg(b, B); seg(A, B); if (tA < Math.min(0, tB)) seg(tB > 0 ? A : B, pos); if (tA > Math.max(0, tB)) seg(tB > 0 ? B : A, pos); if (dist(A, B) > 1e-9) { arrow(A, B); arrow(B, A); }
    } else if (c.t === 'ang') {
      const x = S.lineX(s, E[c.e[0]], E[c.e[1]]); if (!x) return; const w = c.e.map((id, i) => { const e = E[id]; return S.angOf(s.pts[c.f[i] ? e.b : e.a], s.pts[c.f[i] ? e.a : e.b]); }), r = dist(x, pos) || 1; let d = w[1] - w[0]; d = Math.atan2(Math.sin(d), Math.cos(d));
      const at = k => [x[0] + r * Math.cos(w[0] + d * k), x[1] + r * Math.sin(w[0] + d * k)]; for (let i = 0; i < 24; i++) seg(at(i / 24), at((i + 1) / 24)); arrow(at(0), at(.05)); arrow(at(1), at(.95)); suf = '°';
    } else { const e = E[c.e[0]], o = s.pts[e.o], r = S.rOf(s, e), a = S.angOf(o, pos), q = k => [o[0] + k * r * Math.cos(a), o[1] + k * r * Math.sin(a)]; if (c.t === 'dia') { seg(q(-1), pos); arrow(q(-1), q(1)); arrow(q(1), q(-1)); pre = 'Ø '; } else { seg(dist(o, pos) > r ? q(1) : pos, dist(o, pos) > r ? pos : q(1)); arrow(q(1), dist(o, pos) > r ? pos : o); pre = 'R '; } }
    const t = (c.x ? 'Σ ' : '') + pre + fmt(c.v) + suf, q = P(pos); g.font = '500 14px "Segoe UI",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(t).width / 2 + 4; g.fillStyle = C.paper; g.fillRect(q[0] - w, q[1] - 10, 2 * w, 20); g.fillStyle = col; g.fillText(t, q[0], q[1] + .5); if (!ghost) this.labels.push([c.id, [q[0] - w, q[1] - 11, q[0] + w, q[1] + 11]]);
  }
}
const segD = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]); };
function circ(a, b, c) { const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-9) return null; const q = p => p[0] ** 2 + p[1] ** 2; return [(q(a) * (b[1] - c[1]) + q(b) * (c[1] - a[1]) + q(c) * (a[1] - b[1])) / d, (q(a) * (c[0] - b[0]) + q(b) * (a[0] - c[0]) + q(c) * (b[0] - a[0])) / d]; }
