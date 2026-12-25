// 3D-Ansicht: Kamera, Darstellung, Auswahl im Modell.
import * as T from '../vendor/three.js';
const v3 = a => new T.Vector3(...a);
export const ORIENT = {
  front: ['Vorne', [0, 0, 1], [0, 1, 0]], back: ['Hinten', [0, 0, -1], [0, 1, 0]], left: ['Links', [-1, 0, 0], [0, 1, 0]], right: ['Rechts', [1, 0, 0], [0, 1, 0]],
  top: ['Oben', [0, 1, 0], [0, 0, -1]], bottom: ['Unten', [0, -1, 0], [0, 0, 1]], iso: ['Isometrisch', [1, .82, 1.15], [0, 1, 0]],
};
const quat = (n, up) => { const z = v3(n).normalize(), x = v3(up).cross(z).normalize(); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, z.clone().cross(x), z)); };

export class View {
  constructor(canvas, onDraw) {
    this.cv = canvas; this.onDraw = onDraw;
    this.gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true }); this.gl.localClippingEnabled = true;
    this.sc = new T.Scene(); this.ortho = new T.OrthographicCamera(); this.per = new T.PerspectiveCamera(28); this.persp = false;
    this.tgt = new T.Vector3(0, 30, 0); this.q = quat(...ORIENT.iso.slice(1)); this.h = 200; this.size = 200;
    this.sc.add(new T.HemisphereLight(0xffffff, 0x8a93a0, 1.7));
    this.lamp = new T.DirectionalLight(0xffffff, 1.9); this.lamp2 = new T.DirectionalLight(0xffffff, .5); this.sc.add(this.lamp, this.lamp2, this.lamp.target, this.lamp2.target);
    this.g = {}; for (const k of ['model', 'prev', 'sel', 'hov', 'planes', 'sk', 'heat']) this.sc.add(this.g[k] = new T.Group());
    this.ray = new T.Raycaster(); this.style = 'edges'; this.color = '#aab4bf'; this.clip = null; this.planes = [];
    this.dirty = true; new ResizeObserver(() => this.resize()).observe(canvas.parentElement); this.resize();
    const loop = t => { requestAnimationFrame(loop); if (this.anim) this.stepAnim(t); if (this.dirty) { this.dirty = false; this.render(); } }; requestAnimationFrame(loop);
  }
  resize() { const e = this.cv.parentElement; this.w = e.clientWidth || 1; this.ht = e.clientHeight || 1; this.gl.setPixelRatio(Math.min(2, devicePixelRatio)); this.gl.setSize(this.w, this.ht, false); this.dirty = true; }
  get cam() { return this.persp ? this.per : this.ortho; }
  get mmpx() { return this.h / this.ht; }
  place() {
    const c = this.cam, a = this.w / this.ht, d = this.persp ? this.h / 2 / Math.tan(14 * Math.PI / 180) : this.size * 6 + this.h * 2;
    c.quaternion.copy(this.q); c.position.set(0, 0, d).applyQuaternion(this.q).add(this.tgt);
    if (this.persp) { c.aspect = a; c.near = Math.max(d / 200, d - this.size * 6); } else { c.top = this.h / 2; c.bottom = -c.top; c.right = c.top * a; c.left = -c.right; c.near = .1; }
    c.far = d + this.size * 6 + this.h; c.updateProjectionMatrix(); c.updateMatrixWorld();
    for (const [l, p] of [[this.lamp, [-.5, .9, 1]], [this.lamp2, [1, -.3, .4]]]) { l.position.set(...p).applyQuaternion(this.q).add(this.tgt); l.target.position.copy(this.tgt); l.target.updateMatrixWorld(); }
  }
  /** Farbkarte statt Modell: {pos, col} mit je drei Punkten pro Dreieck. */
  setHeat(d) {
    this.clear(this.g.heat); this.g.model.visible = !d; if (!d) return; const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(d.pos, 3)); g.setAttribute('color', new T.BufferAttribute(d.col, 3)); g.computeVertexNormals();
    this.g.heat.add(new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: .8, side: T.DoubleSide })));
  }
  /** Foto-Ansicht: {mat|null, of(material), light, floor} oder null. */
  setPhoto(p) {
    this.photo = p; const L = this.sc.children.find(o => o.isHemisphereLight); L.visible = !p; this.lamp.visible = this.lamp2.visible = !p; this.gl.shadowMap.enabled = !!p; this.gl.shadowMap.type = T.PCFSoftShadowMap; this.gl.toneMapping = p ? T.ACESFilmicToneMapping : T.NoToneMapping; this.gl.toneMappingExposure = 1.1;
    if (p && !this.env) { // Studio aus Leuchtflächen, daraus eine Umgebungskarte
      const s = new T.Scene(), box = (c, k, sz, at) => { const m = new T.Mesh(new T.BoxGeometry(...sz), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...at); s.add(m); }; box(0xb4bbc3, .85, [20, 12, 20], [0, 2, 0]); box(0xffffff, 12, [7, .1, 5], [0, 7.8, 0]); box(0xffffff, 6, [.1, 5, 7], [-9.800, 3, 2]); box(0xffffff, 3, [.1, 6, 4], [9.800, 2, -3]); box(0xfff1e0, 4, [6, 3, .1], [3, 4, 9.800]); const g = new T.PMREMGenerator(this.gl); this.env = g.fromScene(s, .03).texture; g.dispose();
    }
    this.sc.environment = p ? this.env : null; if (p && !this.sun) { this.sun = new T.DirectionalLight(0xffffff, 1.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.radius = 6; this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .02; this.sc.add(this.sun, this.sun.target); } if (this.sun) this.sun.visible = !!p;
    this.setModel(this.r); if (p) this.setLight(p.light);
  }
  setLight(a) { if (!this.sun || !this.box) return; const w = a * Math.PI / 180, S = this.size, c = this.center, C = this.sun.shadow.camera; this.sun.position.set(c.x + Math.sin(w) * S * 1.1, c.y + S * 1.7, c.z + Math.cos(w) * S * 1.1); this.sun.target.position.copy(c); this.sun.target.updateMatrixWorld(); C.left = C.bottom = -S * 1.1; C.right = C.top = S * 1.1; C.near = S * .1; C.far = S * 5; C.updateProjectionMatrix(); this.dirty = true; }
  async snapshot(w, ht, bg) { const o = this.sc.background; this.gl.setPixelRatio(1); this.gl.setSize(w, ht, false); this.sc.background = bg ? new T.Color(bg) : null; if (bg) this.gl.toneMapping = T.ACESFilmicToneMapping; const tm = this.sc.background; if (tm) { this.sc.background = null; this.gl.setClearColor(tm, 1); } this.place(); this.gl.render(this.sc, this.cam); const b = await new Promise(r => this.cv.toBlob(r, 'image/png')); this.gl.setClearColor(0, 0); this.sc.background = o; this.resize(); return b; }
  /** Kamera um die eigenen Achsen drehen (3D-Maus). */
  spin(x, y, z) { const c = this.center || this.tgt, r = new T.Quaternion(); [[x, [1, 0, 0]], [y, [0, 1, 0]], [z, [0, 0, 1]]].forEach(([a, v]) => { r.premultiply(new T.Quaternion().setFromAxisAngle(v3(v).applyQuaternion(this.q), a)); }); this.q.premultiply(r).normalize(); this.tgt.sub(c).applyQuaternion(r).add(c); this.dirty = true; }
  studio(g, m) {
    const mk = o => new T.MeshPhysicalMaterial({ metalness: o.metalness, roughness: o.roughness, clearcoat: o.clear, clearcoatRoughness: .3, color: o.color || 0xffffff, vertexColors: !o.color }), geo = this.geo(m); let M;
    if (this.photo.mat) M = mk(this.photo.mat); else { const L = {}; M = []; for (const [, , , s, n, k] of m.cols) { const i = L[k] ??= M.push(mk(this.photo.of(k))) - 1; geo.addGroup(s, n, i); } }
    const b = new T.Mesh(geo, M); b.castShadow = b.receiveShadow = true; g.add(b); if (this.photo.floor) { const s = this.size * 8, f = new T.Mesh(new T.PlaneGeometry(s, s), new T.ShadowMaterial({ opacity: .32 })); f.rotation.x = -Math.PI / 2; f.position.set(this.center.x, this.box[0][1] - this.size * .0005, this.center.z); f.receiveShadow = true; g.add(f); }
  }
  render() { this.place(); this.gl.render(this.sc, this.cam); this.onDraw(); }
  project(p) { const v = v3(p).project(this.cam); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.ht]; }
  castAt(x, y) { this.place(); this.ray.setFromCamera(new T.Vector2(x / this.w * 2 - 1, 1 - y / this.ht * 2), this.cam); return this.ray; }
  onPlane(x, y, f) {
    const r = this.castAt(x, y).ray, n = v3(f.n), k = r.direction.dot(n); if (Math.abs(k) < 1e-6) return null;
    const p = r.origin.clone().addScaledVector(r.direction, v3(f.o).sub(r.origin).dot(n) / k).sub(v3(f.o)); return [p.dot(v3(f.x)), p.dot(v3(f.y))];
  }
  /* Kamerabewegung */
  orbit(dx, dy) {
    const c = this.center || this.tgt, k = .0075, r = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0).applyQuaternion(this.q), -dx * k).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0).applyQuaternion(this.q), -dy * k));
    this.q.premultiply(r).normalize(); this.tgt.sub(c).applyQuaternion(r).add(c); this.dirty = true;
  }
  pan(dx, dy) { this.tgt.add(new T.Vector3(-dx * this.mmpx, dy * this.mmpx, 0).applyQuaternion(this.q)); this.dirty = true; }
  zoom(f, x = this.w / 2, y = this.ht / 2) {
    const h = Math.min(1e5, Math.max(.05, this.h * f)), k = (this.h - h) / this.ht;
    this.tgt.add(new T.Vector3((x - this.w / 2) * k, (this.ht / 2 - y) * k, 0).applyQuaternion(this.q)); this.h = h; this.dirty = true;
  }
  to(q, tgt, h) {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { this.q.copy(q); this.tgt.copy(tgt); this.h = h; this.dirty = true; return; }
    this.anim = { t0: performance.now(), a: [this.q.clone(), this.tgt.clone(), this.h], b: [q, tgt, h] };
  }
  stepAnim(t) {
    const { t0, a, b } = this.anim; let k = Math.max(0, Math.min(1, (t - t0) / 320)); const e = k * k * (3 - 2 * k);
    this.q.slerpQuaternions(a[0], b[0], e); this.tgt.lerpVectors(a[1], b[1], e); this.h = a[2] * (b[2] / a[2]) ** e; this.dirty = true; if (k === 1) this.anim = null;
  }
  fitTo(q, pts) {
    const iq = q.clone().invert(), b = new T.Box3().setFromPoints(pts.map(p => v3(p).applyQuaternion(iq))), s = b.getSize(new T.Vector3());
    this.to(q, b.getCenter(new T.Vector3()).applyQuaternion(q), Math.max(s.y, s.x * this.ht / this.w, 5) * 1.35);
  }
  corners() { const [a, b] = this.box || [[-60, -45, -45], [60, 45, 45]]; return [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1 ? a[0] : b[0], i & 2 ? a[1] : b[1], i & 4 ? a[2] : b[2]]); }
  fit() { this.fitTo(this.q.clone(), this.corners()); }
  orient(k) { this.fitTo(quat(...ORIENT[k].slice(1)), this.corners()); }
  face(f, pts) { this.fitTo(quat(f.n, f.y), pts?.length ? pts : this.corners()); }
  /* Inhalt */
  clear(g) { for (const o of [...g.children]) { g.remove(o); o.geometry?.dispose(); [].concat(o.material || []).forEach(m => m.dispose()); } this.dirty = true; }
  geo(m) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(m.nor, 3)); g.setIndex(new T.BufferAttribute(m.idx, 1));
    if (m.cols) { const c = new Float32Array(m.pos.length), k = new T.Color(); for (const [s, n, hex] of m.cols) { k.set(hex); for (let i = s; i < s + n; i++) k.toArray(c, i * 3); } g.setAttribute('color', new T.BufferAttribute(c, 3)); } return g; }
  fat(arr, color, w, top) {
    const l = new T.LineSegments2(new T.LineSegmentsGeometry().setPositions(arr), new T.LineMaterial({ color, linewidth: w, depthTest: !top, transparent: !!top, clippingPlanes: this.clip ? [this.clip] : [] })); l.renderOrder = top ? 5 : 1; return l;
  }
  get dark() { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; }
  body(g, m) {
    if (!m) return; if (this.photo && g === this.g.model) return this.studio(g, m); const cp = this.clip ? [this.clip] : [], s = this.style, ink = this.dark && (this.ghost || s === 'wire' || s === 'hidden') ? 0xd5dbe3 : 0x20262e;
    if (s !== 'wire') {
      const geo = this.geo(m), o = { polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 40, clippingPlanes: cp, ...(this.ghost && { transparent: true, opacity: .4 }) };
      const front = s === 'hidden' ? new T.MeshBasicMaterial({ color: this.dark ? 0x20252c : 0xffffff, ...o }) : new T.MeshStandardMaterial({ color: m.cols ? 0xffffff : this.color, vertexColors: !!m.cols, metalness: .15, roughness: .55, ...o });
      g.add(new T.Mesh(geo, front)); if (this.clip) {
        // Schnittfläche: Rückseiten minus Vorderseiten im Stencil, dann Ebene füllen
        const st = (side, op) => { const m = new T.Mesh(geo.clone(), new T.MeshBasicMaterial({ side, clippingPlanes: cp, depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: T.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op })); m.renderOrder = -2; return m; };
        const L = this.size * 3, cap = new T.Mesh(new T.PlaneGeometry(L, L), new T.MeshBasicMaterial({ color: 0xd9a441, side: T.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: T.NotEqualStencilFunc, stencilFail: T.ZeroStencilOp, stencilZFail: T.ZeroStencilOp, stencilZPass: T.ZeroStencilOp, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 40 }));
        this.clip.projectPoint(this.center || this.tgt, cap.position); cap.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), this.clip.normal); cap.renderOrder = -1;
        g.add(st(T.BackSide, T.IncrementWrapStencilOp), st(T.FrontSide, T.DecrementWrapStencilOp), cap);
      }
    }
    if (s !== 'shaded') g.add(this.fat(m.lines, ink, 1.4));
  }
  setModel(r) {
    this.clear(this.g.model); this.r = r; const m = r?.mesh; this.pickMesh?.geometry.dispose(); this.pickMesh = null;
    this.box = m ? [r.props.min, r.props.max] : null;
    if (m) { this.center = v3(r.props.min).add(v3(r.props.max)).multiplyScalar(.5); this.size = Math.max(50, v3(r.props.min).distanceTo(v3(r.props.max)), ...r.props.min.map(Math.abs), ...r.props.max.map(Math.abs)); this.body(this.g.model, m); this.pickMesh = new T.Mesh(this.geo(m), new T.MeshBasicMaterial({ side: T.DoubleSide })); }
    else { this.center = null; this.size = 200; }
    this.setPlanes(this.planes); this.dirty = true;
  }
  setPreview(p) {
    this.clear(this.g.prev); const tool = p?.kind === 'tool'; this.g.model.visible = !(p?.mesh && !tool); this.dirty = true; if (!p?.mesh) return;
    if (!tool) return this.body(this.g.prev, p.mesh);
    const c = p.op === 'cut' ? 0xe5533d : 0xf2c230;
    this.g.prev.add(new T.Mesh(this.geo(p.mesh), new T.MeshStandardMaterial({ color: c, transparent: true, opacity: .5, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })), this.fat(p.mesh.lines, 0x5b4a10, 1.2, p.op === 'cut'));
  }
  setMarks(g, items, color) {
    this.clear(this.g[g]); const m = this.r?.mesh;
    const F = items.filter(it => it.k === 'face' && m?.faces[it.i]);
    if (F.length) { const n = F.reduce((t, it) => t + m.faces[it.i][1], 0), idx = new Uint32Array(n); let o = 0; for (const it of F) { const [s, c] = m.faces[it.i]; idx.set(m.idx.subarray(s, s + c), o); o += c; } const geo = this.geo({ ...m, cols: null, idx }); this.g[g].add(new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity: g === 'sel' ? .55 : .3, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, clippingPlanes: this.clip ? [this.clip] : [] }))); }
    for (const it of items) {
      if (it.k === 'edge' && m?.edges[it.i]) { const [s, c] = m.edges[it.i]; this.g[g].add(this.fat(m.lines.slice(s * 3, (s + c) * 3), color, 4, true)); }
    }
  }
  /** planes: [{ref, name, f, on}] */
  setPlanes(list) {
    this.planes = list; this.clear(this.g.planes); const R = this.planeR = this.box ? this.size * .42 + 12 : 55;
    for (const p of list) {
      const c = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([a, b]) => v3(p.f.o).addScaledVector(v3(p.f.x), a).addScaledVector(v3(p.f.y), b)), col = p.on ? 0x2f7df6 : 0x7088a8;
      const g = new T.BufferGeometry().setFromPoints(c); g.setIndex([0, 1, 2, 0, 2, 3]);
      this.g.planes.add(new T.Mesh(g, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: p.on ? .2 : .07, side: T.DoubleSide, depthWrite: false })), this.fat(c.flatMap((q, i) => [...q.toArray(), ...c[(i + 1) % 4].toArray()]), col, p.on ? 2 : 1));
    }
  }
  /** lines: [{pts:[[x,y,z],..], color, w}] */
  setSketches(list) { this.clear(this.g.sk); for (const l of list) if (l.arr.length) this.g.sk.add(this.fat(l.arr, l.color, l.w, true)); }
  setClip(c) { this.clip = c ? new T.Plane(v3(c.n).negate(), v3(c.n).dot(v3(c.o))) : null; this.setModel(this.r); }
  /* Auswahl */
  pick(x, y, want = () => true) {
    const ray = this.castAt(x, y), m = this.r?.mesh, clip = p => !this.clip || this.clip.distanceToPoint(p) > -1e-4; let hit = null;
    if (m && this.pickMesh) hit = ray.intersectObject(this.pickMesh).find(h => clip(h.point));
    if (m && want('edge')) {
      const L = m.lines, M = new T.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse), v = new T.Vector3(), N = L.length / 3, sx = new Float32Array(N), sy = new Float32Array(N);
      for (let i = 0; i < N; i++) { v.fromArray(L, i * 3).applyMatrix4(M); sx[i] = (v.x + 1) / 2 * this.w; sy[i] = (1 - v.y) / 2 * this.ht; }
      let best = 7, bi = -1; const view = ray.ray.direction, o = ray.ray.origin, lim = hit ? hit.point.clone().sub(o).dot(view) + this.mmpx * 14 : Infinity;
      m.edges.forEach(([s, c], e) => { for (let i = s; i < s + c; i += 2) {
        const dx = sx[i + 1] - sx[i], dy = sy[i + 1] - sy[i], t = Math.max(0, Math.min(1, ((x - sx[i]) * dx + (y - sy[i]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(sx[i] + dx * t - x, sy[i] + dy * t - y);
        if (d < best) { const p = new T.Vector3().fromArray(L, i * 3).lerp(v.fromArray(L, i * 3 + 3), t); if ((this.style === 'wire' || p.clone().sub(o).dot(view) <= lim) && clip(p)) { best = d; bi = e; } }
      } });
      if (bi >= 0) return { k: 'edge', i: bi };
    }
    if (hit && want('face')) { const f = hit.faceIndex * 3; return { k: 'face', i: m.faces.findIndex(([s, c]) => f >= s && f < s + c), at: hit.point.toArray() }; }
    if (want('plane')) {
      let b = null; for (const p of this.planes) { const q = this.onPlane(x, y, p.f); if (q && Math.max(Math.abs(q[0]), Math.abs(q[1])) < this.planeR) { const d = v3(p.f.o).addScaledVector(v3(p.f.x), q[0]).addScaledVector(v3(p.f.y), q[1]).sub(ray.ray.origin).dot(ray.ray.direction); if (!b || d < b.d) b = { d, ref: p.ref }; } }
      if (b) return { ...b.ref };
    }
    return null;
  }
}
