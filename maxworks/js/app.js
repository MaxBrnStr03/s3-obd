import { View, ORIENT } from './view.js';
import { SketchEditor, RELN, HINT } from './sketchui.js';
import { newSketch, solve, poly } from './sketch.js';
import { SAMPLES } from './samples.js';
import { icon } from './icons.js';
import { calc, isExpr, envOf, applyVars, NAME, snapCfg, useCfg } from './vars.js';
import { MATES, geom, allowed, solveAsm, dofAsm, tryMate, merge, refOf, meshTeeth } from './asm.js';
import { TOOLBOX, newAsm, sampleAsm, sampleGear, sampleCrank } from './parts.js';
import { PITCH, PROFILES } from './special.js';
import { makeTools } from './tools.js';
import { qmul, qnorm } from './topo.js';
const $ = i => document.getElementById(i), clone = o => JSON.parse(JSON.stringify(o));
const h = (tag, a = {}, ...ch) => { const e = document.createElement(tag); for (const k in a) k === 'html' ? e.innerHTML = a[k] : k.startsWith('on') ? e[k.toLowerCase()] = a[k] : a[k] === true ? e.setAttribute(k, '') : a[k] !== false && a[k] != null && e.setAttribute(k, a[k]); e.append(...ch.filter(c => c != null)); return e; };
const fmt = (v, d = 3) => v.toLocaleString('de-DE', { maximumFractionDigits: d });

/* ---------- Kernel-Anbindung ---------- */
const kernel = {
  n: 0, wait: new Map(),
  async start(prog) {
    const res = await fetch(new URL('../vendor/replicad_single.wasm', import.meta.url)); if (!res.ok) throw Error('Kernel-Datei nicht erreichbar (' + res.status + ')');
    const parts = []; let n = 0; const rd = res.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; prog(n); }
    const buf = new Uint8Array(n); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    const font = await fetch(new URL('../fonts/inter-600.woff', import.meta.url)).then(r => r.ok ? r.arrayBuffer() : null, () => null);
    try {
      this.w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      this.w.onmessage = ({ data }) => { const p = this.wait.get(data.id); this.wait.delete(data.id); 'ok' in data ? p.res(data.ok) : p.rej(Error(data.err)); };
      await new Promise((res, rej) => { this.w.onerror = e => { e.preventDefault?.(); rej(Error('worker')); }; this.call('init', { wasm: buf, font }).then(res, rej); });
      this.w.onerror = () => { for (const p of this.wait.values()) p.rej(Error('Der Geometriekern ist abgestürzt. Bitte Seite neu laden.')); this.wait.clear(); };
    } catch { // Ohne Worker im Hauptthread rechnen
      this.w?.terminate(); this.w = null; this.wait.clear(); const [k, l] = await Promise.all([import('./kernel.js'), import('../vendor/replicad_single.js')]); await k.init(l.default, buf, font); this.api = k.API;
    }
  },
  call(fn, arg) { if (this.api) return Promise.resolve().then(() => this.api[fn](arg)); return new Promise((res, rej) => { const id = ++this.n; this.wait.set(id, { res, rej }); this.w.postMessage({ id, fn, arg }); }); },
};

/* ---------- Daten ---------- */
const MATS = { stahl: ['Stahl S235', 7.85, '#a7b0ba'], edelstahl: ['Edelstahl 1.4301', 7.9, '#c3c8cd'], alu: ['Aluminium EN AW-6082', 2.7, '#bcc6d0'], messing: ['Messing CuZn39Pb3', 8.47, '#cfae55'], kupfer: ['Kupfer', 8.96, '#c67b52'], titan: ['Titan Ti-6Al-4V', 4.43, '#9b9a98'], holz: ['Buche', .72, '#c79a68'],
  pla: ['PLA', 1.24, '#3f7fbf'], pla_plus: ['PLA+', 1.24, '#d0d3d6'], pla_cf: ['PLA-CF (Carbonfaser)', 1.29, '#3a3d41'], petg: ['PETG', 1.27, '#3f9d86'], abs: ['ABS', 1.05, '#4f7fb5'], asa: ['ASA', 1.07, '#8a9096'], tpu: ['TPU 95A (flexibel)', 1.21, '#c9493f'], pa: ['Nylon PA6', 1.14, '#e6e1d3'], pa_cf: ['Nylon PA-CF (Carbonfaser)', 1.17, '#2f3235'], pc: ['Polycarbonat PC', 1.2, '#dfe5ea'], harz: ['Kunstharz (SLA)', 1.15, '#9aa3ab'] };
// Übliche Richtwerte für den 3D-Druck: Düse, Bett, Hinweis. Maßgeblich ist die Angabe auf der Rolle.
const PRINT = { pla: ['200–220', '50–60', 'Am einfachsten zu drucken. Wird ab etwa 55 °C weich.'], pla_plus: ['210–230', '50–60', 'Zäher als normales PLA.'], pla_cf: ['210–230', '50–60', 'Steif und matt. Gehärtete Düse nötig.'], petg: ['230–250', '70–85', 'Zäh, für draußen geeignet. Neigt zum Fädenziehen.'], abs: ['230–260', '90–110', 'Hitzefest bis etwa 95 °C. Geschlossener Drucker empfohlen, gut lüften.'], asa: ['240–260', '90–110', 'Wie ABS, dazu UV-beständig. Geschlossener Drucker empfohlen, gut lüften.'], tpu: ['215–235', '40–60', 'Biegsam wie Gummi. Langsam drucken.'], pa: ['240–270', '70–90', 'Zäh und abriebfest. Filament vorher trocknen.'], pa_cf: ['260–290', '80–100', 'Sehr steif. Gehärtete Düse nötig, Filament trocknen.'], pc: ['260–290', '100–115', 'Sehr fest und hitzebeständig. Geschlossener Drucker nötig.'], harz: [null, null, 'Für Harzdrucker. Belichtungszeit nach Angabe des Herstellers.'] };
const matGroups = f => ({ ...(!f && { 'Metall und Holz': Object.fromEntries(Object.entries(MATS).filter(([k]) => !PRINT[k]).map(([k, m]) => [k, m[0]])) }), '3D-Druck': Object.fromEntries(Object.keys(PRINT).map(k => [k, MATS[k][0]])) });
const printInfo = k => PRINT[k] ? (PRINT[k][0] ? `Düse ${PRINT[k][0]} °C, Bett ${PRINT[k][1]} °C. ` : '') + PRINT[k][2] : '';
const HOLES = { M3: [3.4, 6.5, 3.4, 6.7, 2.5], M4: [4.5, 8, 4.4, 9, 3.3], M5: [5.5, 10, 5.4, 11.2, 4.2], M6: [6.6, 11, 6.4, 13.4, 5], M8: [9, 15, 8.6, 17.9, 6.8], M10: [11, 18, 10.6, 22.4, 8.5], M12: [13.5, 20, 12.6, 26.9, 10.2] };
const STD = { XY: { name: 'Ebene vorne', f: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] } }, XZ: { name: 'Ebene oben', f: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] } }, YZ: { name: 'Ebene rechts', f: { o: [0, 0, 0], x: [0, 0, -1], y: [0, 1, 0], n: [1, 0, 0] } } };
const opOf = f => f.op !== 'add', pick = (k, label, acc, o = {}) => ({ k, label, t: 'pick', acc, ...o }), num = (k, label, o = {}) => ({ k, label, t: 'num', ...o }), chk = (k, label, o = {}) => ({ k, label, t: 'chk', ...o }), sel = (k, label, opts, o = {}) => ({ k, label, t: 'sel', opts, ...o });
const one = { one: true }, blind = f => f.end === 'blind' || f.end === 'mid';
const F = {
  sketch: { n: 'Skizze', ic: 'sketch' },
  extrude: { n: f => opOf(f) ? 'Linear ausgetragener Schnitt' : 'Linear ausgetragener Aufsatz', s: f => opOf(f) ? 'Schnitt' : 'Aufsatz', ic: f => opOf(f) ? 'cut' : 'extrude', d: () => ({ end: 'blind', depth: 20, flip: false, ta: 0, thin: false, tw: 2 }), fl: [pick('sketch', 'Skizze', ['sketch'], one), sel('end', 'Endbedingung', f => opOf(f) ? { blind: 'Blind', mid: 'Von der Mitte', through: 'Durch alles', face: 'Bis Fläche', both: 'Durch alles, beide Richtungen' } : { blind: 'Blind', mid: 'Von der Mitte', face: 'Bis Fläche' }), pick('toFace', 'Zielfläche', ['face'], { one: true, show: f => f.end === 'face' }), num('depth', 'Tiefe (mm)', { show: blind }), chk('flip', 'Richtung umkehren', { show: f => !['mid', 'both', 'face'].includes(f.end) }), num('ta', 'Formschräge (°)', { show: f => f.end !== 'mid' && f.end !== 'both' }), chk('thin', 'Dünnwandig'), num('tw', 'Wandstärke (mm)', { show: f => f.thin })] },
  revolve: { n: f => opOf(f) ? 'Rotierter Schnitt' : 'Rotierter Aufsatz', s: f => opOf(f) ? 'Rotationsschnitt' : 'Rotation', ic: f => opOf(f) ? 'revcut' : 'revolve', d: () => ({ axis: 'line', angle: 360, flip: false }), fl: [pick('sketch', 'Profilskizze', ['sketch'], one), sel('axis', 'Drehachse', () => ({ line: 'Mittellinie der Skizze', x: 'Horizontale Skizzenachse', y: 'Vertikale Skizzenachse' })), num('angle', 'Winkel (°)'), chk('flip', 'Drehrichtung umkehren', { show: f => f.angle < 360 })] },
  sweep: { n: f => opOf(f) ? 'Ausgetragener Schnitt' : 'Ausgetragener Aufsatz', s: () => 'Austragung', ic: () => 'sweep', d: () => ({}), fl: [pick('sketch', 'Profil', ['sketch'], one), pick('path', 'Pfad', ['sketch'], one)] },
  loft: { n: f => opOf(f) ? 'Ausgeformter Schnitt' : 'Ausgeformter Aufsatz', s: () => 'Ausformung', ic: () => 'loft', d: () => ({ sketches: [], ruled: false }), fl: [pick('sketches', 'Profile in Reihenfolge', ['sketch']), chk('ruled', 'Gerade Übergänge')] },
  hole: { n: 'Bohrungsassistent', s: () => 'Bohrung', ic: 'hole', d: () => ({ kind: 'simple', size: 'M6', d: 6.6, d2: 11, h2: 6.4, end: 'through', depth: 20, flip: false }), fl: [pick('sketch', 'Skizze mit Punkten', ['sketch'], one), sel('kind', 'Art', () => ({ simple: 'Durchgangsbohrung', cbore: 'Zylindersenkung', csk: 'Kegelsenkung 90°', tap: 'Kernloch für Gewinde' }), { hole: true }), sel('size', 'Größe', () => ({ ...Object.fromEntries(Object.keys(HOLES).map(k => [k, k])), frei: 'Benutzerdefiniert' }), { hole: true }), num('d', 'Durchmesser (mm)', { free: true }), num('d2', 'Senkdurchmesser (mm)', { free: true, show: f => f.kind === 'cbore' || f.kind === 'csk' }), num('h2', 'Senktiefe (mm)', { free: true, show: f => f.kind === 'cbore' }), sel('end', 'Endbedingung', () => ({ through: 'Durch alles', blind: 'Blind' })), num('depth', 'Tiefe (mm)', { show: f => f.end === 'blind' }), chk('flip', 'Richtung umkehren')] },
  fillet: { n: 'Verrundung', ic: 'fillet', d: () => ({ edges: [], r: 3 }), fl: [pick('edges', 'Kanten', ['edge']), num('r', 'Radius (mm)')] },
  chamfer: { n: 'Fase', ic: 'chamfer', d: () => ({ edges: [], r: 1 }), fl: [pick('edges', 'Kanten', ['edge']), num('r', 'Abstand (mm)')] },
  shell: { n: 'Wandung', ic: 'shell', d: () => ({ faces: [], t: 2 }), fl: [pick('faces', 'Offene Flächen', ['face']), num('t', 'Wandstärke (mm)')] },
  draft: { n: 'Formschräge', ic: 'draft', d: () => ({ faces: [], plane: null, angle: 3, flip: false }), fl: [pick('plane', 'Neutrale Ebene', ['plane'], one), pick('faces', 'Zu schrägende Flächen', ['face']), num('angle', 'Winkel (°)'), chk('flip', 'Richtung umkehren')] },
  text: { n: 'Text', ic: 'text', d: () => ({ plane: null, text: 'MaxWorks', size: 8, depth: 1, px: 0, py: 0, rot: 0, op: 'add' }), fl: [pick('plane', 'Fläche oder Ebene', ['plane'], one), { k: 'text', label: 'Text', t: 'txt' }, sel('op', 'Art', () => ({ add: 'Erhaben', cut: 'Vertieft (Gravur)' })), num('size', 'Schrifthöhe (mm)'), num('depth', 'Höhe / Tiefe (mm)'), num('px', 'Position waagerecht (mm)'), num('py', 'Position senkrecht (mm)'), num('rot', 'Drehung (°)')] },
  scale: { n: 'Skalieren', ic: 'scale', d: () => ({ k: 1 }), fl: [num('k', 'Faktor')] },
  lpattern: { n: 'Lineares Muster', ic: 'lpattern', d: () => ({ feats: [], dir: { k: 'std', v: 'X' }, n: 3, gap: 20, flip: false, two: false, dir2: { k: 'std', v: 'Z' }, n2: 2, gap2: 20, flip2: false }), fl: [pick('feats', 'Zu musternde Features', ['feat']), pick('dir', 'Richtung 1', ['axis'], one), num('n', 'Anzahl', { int: 1 }), num('gap', 'Abstand (mm)'), chk('flip', 'Umkehren'), chk('two', 'Zweite Richtung'), pick('dir2', 'Richtung 2', ['axis'], { one: true, show: f => f.two }), num('n2', 'Anzahl', { int: 1, show: f => f.two }), num('gap2', 'Abstand (mm)', { show: f => f.two }), chk('flip2', 'Umkehren', { show: f => f.two })] },
  cpattern: { n: 'Kreismuster', ic: 'cpattern', d: () => ({ feats: [], axis: { k: 'std', v: 'Y' }, n: 6, angle: 360 }), fl: [pick('feats', 'Zu musternde Features', ['feat']), pick('axis', 'Achse', ['axis'], one), num('n', 'Anzahl', { int: 1 }), num('angle', 'Gesamtwinkel (°)')] },
  mirror: { n: 'Spiegeln', ic: 'mirror', d: () => ({ plane: null, feats: [], body: false }), fl: [pick('plane', 'Spiegelebene', ['plane'], one), chk('body', 'Ganzen Körper spiegeln'), pick('feats', 'Zu spiegelnde Features', ['feat'], { show: f => !f.body })] },
  plane: { n: 'Referenzebene', s: () => 'Ebene', ic: 'plane', d: () => ({ base: null, off: 20, flip: false }), fl: [pick('base', 'Parallel zu', ['plane'], one), num('off', 'Abstand (mm)', { min: 0 }), chk('flip', 'Umkehren')] },
  gear: { n: 'Zahnrad', ic: 'gear', d: () => ({ plane: { k: 'std', v: 'XY' }, m: 2, z: 24, b: 10, bore: 8, beta: 0, bl: 0, px: 0, py: 0, op: 'add' }), fl: [pick('plane', 'Fläche oder Ebene', ['plane'], one), num('m', 'Modul (mm)'), num('z', 'Zähnezahl', { int: 8 }), num('b', 'Breite (mm)'), num('bore', 'Bohrung (mm), 0 für keine'), num('beta', 'Schrägungswinkel (°)'), num('bl', 'Flankenspiel (mm)'), num('px', 'Position waagerecht (mm)'), num('py', 'Position senkrecht (mm)')] },
  thread: { n: 'Gewinde', ic: 'thread', d: () => ({ face: null, size: 'M8', p: 1.25, all: true, len: 15, c: 0, flip: false }), fl: [pick('face', 'Zylinderfläche', ['face'], one), sel('size', 'Größe', () => Object.fromEntries([...Object.keys(PITCH).map(k => [k, `${k} × ${fmt(PITCH[k])}`]), ['frei', 'Benutzerdefiniert']]), { thr: true }), num('d', 'Nenndurchmesser (mm), nur bei Bohrungen', { show: f => f.size === 'frei' }), num('p', 'Steigung (mm)', { show: f => f.size === 'frei' }), chk('all', 'Ganze Länge'), num('len', 'Gewindelänge (mm)', { show: f => !f.all }), chk('flip', 'Am anderen Ende beginnen', { show: f => !f.all }), num('c', 'Spiel für 3D-Druck (mm)')] },
  sheet: { n: 'Basisblech', s: () => 'Blech', ic: 'sheet', d: () => ({ t: 2, r: 2, k: .44, flip: false }), fl: [pick('sketch', 'Skizze', ['sketch'], one), num('t', 'Blechdicke (mm)'), num('r', 'Biegeradius innen (mm)'), num('k', 'K-Faktor'), chk('flip', 'Richtung umkehren')] },
  flange: { n: 'Blechlasche', s: () => 'Lasche', ic: 'flange', d: () => ({ edges: [], angle: 90, len: 25, r: 0, g1: 0, g2: 0 }), fl: [pick('edges', 'Kanten am Blechrand', ['edge']), num('angle', 'Biegewinkel (°)'), num('len', 'Länge außen (mm)'), num('g1', 'Abstand am Anfang (mm)', { min: 0 }), num('g2', 'Abstand am Ende (mm)', { min: 0 }), num('r', 'Biegeradius (mm), 0 wie Basisblech', { min: 0 })] },
  frame: { n: 'Rahmen aus Profilen', s: () => 'Rahmen', ic: 'frame', d: () => ({ sketches: [], prof: 'rect', w: 40, h: 20, s: 2, rot: 0 }), fl: [pick('sketches', 'Skizzen mit Mittellinien der Rohre', ['sketch']), sel('prof', 'Profil', () => PROFILES), num('w', 'Breite / Durchmesser (mm)'), num('h', 'Höhe (mm)', { show: f => f.prof !== 'round' }), num('s', 'Wandstärke (mm)', { show: f => f.prof !== 'bar' }), num('rot', 'Profil drehen (°)')] },
  import: { n: 'Importierter Körper', s: () => 'Import', ic: 'import', fl: [] },
};
const val = (x, f) => typeof x === 'function' ? x(f) : x, fName = f => val(F[f.type].n, f), fIcon = f => val(F[f.type].ic, f);

/* ---------- Zustand ---------- */
let doc = null, res = { frames: {}, errors: {} }, mode = null, selection = [], hover = null, hist = [], hi = -1, tab = 'feat', showPlanes = false, clip = null, ready = false, box = null, parts = {}, parent = null, expl = 0, asmErr = null;
const isAsm = () => doc?.kind === 'asm', env = () => envOf(doc), compOf = id => doc.comps?.find(c => c.id === id);
const view = new View($('gl'), overlay);
const ed = new SketchEditor({ view, commit, changed: () => ui(), toast, ask, status: p => { $('stxy').textContent = `x ${fmt(p[0], 2)}   y ${fmt(p[1], 2)}`; }, hoverEdge: ev => setHover(view.pick(ev.x, ev.y, k => k === 'edge')), edgeAt: ev => { const p = view.pick(ev.x, ev.y, k => k === 'edge'); return p && res.topo.edges[p.i]; } });
const byId = id => doc.features.find(f => f.id === id), nextId = () => 'f' + (Math.max(0, ...doc.features.map(f => +f.id.slice(1) || 0)) + 1);
const refsOf = f => [f.sketch, f.path, ...(f.sketches || []), ...(f.feats || []), f.plane?.id, f.base?.id].filter(Boolean);
const consumer = id => doc.features.find(f => f.sketch === id || f.path === id || f.sketches?.includes(id));

/* ---------- Verlauf und Speichern ---------- */
function commit() {
  if (!isAsm()) { const e = applyVars(doc); if (e.length) toast(e[0]); }
  const j = JSON.stringify(doc); if (hist[hi] === j) return; hist = hist.slice(0, hi + 1).slice(-80); hist.push(j); hi = hist.length - 1; save(); rebuild();
}
function travel(d) {
  const lo = mode?.kind === 'sketch' ? mode.base : 0; if (mode?.kind === 'feat' || mode?.kind === 'mate' || mode?.panel) return; if (hi + d < lo || hi + d >= hist.length) return;
  hi += d; doc = JSON.parse(hist[hi]); if (mode?.kind === 'sketch') { const s = byId(mode.id); ed.sk = s.sk; ed.sel.clear(); ed.st = null; ed.refresh(); } selection = []; save(); rebuild();
}
let db; const store = new Promise(r => { try { const q = indexedDB.open('maxworks', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => r(db = q.result); q.onerror = () => r(null); } catch { r(null); } });
let svT; function save() { clearTimeout(svT); svT = setTimeout(async () => { try { (await store)?.transaction('kv', 'readwrite').objectStore('kv').put(JSON.stringify(parent ? { ...parent.doc, parts: { ...parent.doc.parts, [parent.pid]: doc } } : doc), 'doc'); } catch { /* nur Komfort */ } }, 300); }
const loadSaved = async () => { const d = await store; if (!d) return null; return new Promise(r => { try { const q = d.transaction('kv').objectStore('kv').get('doc'); q.onsuccess = () => r(q.result ? JSON.parse(q.result) : null); q.onerror = () => r(null); } catch { r(null); } }); };
async function setDoc(d, keep) { if (mode) leave(); if (!keep) parent = null; expl = 0; asmErr = null; doc = d; tab = isAsm() ? 'asm' : 'feat'; doc.features.forEach(f => f.sk && solve(f.sk)); hist = []; hi = -1; selection = []; clip = null; view.clip = null; await rebuild(); hist = [JSON.stringify(doc)]; hi = 0; save(); view.orient('iso'); ui(); }
async function download(name, data) {
  try { if (window.claude?.use) { const d = await window.claude.use('downloads'); if (d) { await d.save({ filename: name, data }); return toast(name + ' gespeichert.'); } return toast('Speichern ist in dieser Ansicht nicht verfügbar.'); } }
  catch (e) { return toast(e?.code === 'declined' ? 'Speichern abgebrochen.' : 'Speichern fehlgeschlagen (' + (e?.code || 'unbekannt') + ').'); }
  const a = h('a', { href: URL.createObjectURL(new Blob([data])), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const fileName = () => doc.name.replace(/[\\/:*?"<>|]+/g, '_') || 'Teil';
const saveFile = () => download(fileName() + (window.maxworksDesktop ? '.maxworks' : '.maxworks.json'), JSON.stringify(doc));
async function openFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (['step', 'stp', 'stl'].includes(ext)) {
    if (mode) leave(); if (ext === 'stl' && new DataView(await file.slice(0, 84).arrayBuffer()).byteLength === 84) { const n = new DataView(await file.slice(80, 84).arrayBuffer()).getUint32(0, true); if (84 + n * 50 === file.size) return toast('Binäre STL-Netze lassen sich nicht bearbeiten. Bitte STEP verwenden.'); }
    if (isAsm()) return insertPart({ v: 1, name: file.name.replace(/\.\w+$/, ''), material: 'stahl', features: [{ id: 'f1', type: 'import', name: file.name, fmt: ext === 'stl' ? 'stl' : 'step', data: await file.text() }] });
    doc.features.push({ id: nextId(), type: 'import', name: file.name, fmt: ext === 'stl' ? 'stl' : 'step', data: await file.text() }); commit(); toast('Import läuft …'); setTimeout(() => view.fit(), 1200); return;
  }
  const ins = insertNext; insertNext = false;
  try {
    const clean = d => { if (!Array.isArray(d.features) || d.features.some(f => !F[f.type])) throw 0; return { v: 1, name: String(d.name || 'Teil'), material: MATS[d.material] ? d.material : 'stahl', features: d.features, ...(/^#[\da-f]{6}$/i.test(d.color) && { color: d.color }), ...(Array.isArray(d.vars) && { vars: d.vars.filter(v => NAME.test(v.n)) }), ...(Array.isArray(d.configs) && { configs: d.configs, cfg: d.cfg }), ...(d.drw && { drw: tools.cleanDrw(d.drw) || undefined }) }; };
    const d = JSON.parse(await file.text());
    if (d.kind === 'asm') { if (ins) return toast('Unterbaugruppen werden noch nicht unterstützt. Bitte einzelne Teile einfügen.'); const P = {}; for (const k in d.parts) P[k] = clean(d.parts[k]); await setDoc({ ...newAsm(), name: String(d.name || 'Baugruppe'), parts: P, comps: d.comps.filter(c => P[c.pid]), mates: d.mates.filter(m => MATES[m.t] && (m.t !== 'gear' || m.v > 0)), ...(d.drw && { drw: tools.cleanDrw(d.drw) || undefined }) }); }
    else if (ins) await insertPart(clean(d)); else await setDoc(clean(d));
  } catch { toast('Das ist keine gültige MaxWorks-Datei.'); }
}

/* ---------- Neuaufbau ---------- */
let busy = false, again = false, waiters = [];
const upto = () => { if (mode?.kind === 'sketch') return doc.features.findIndex(f => f.id === mode.id); if (mode?.kind === 'feat') { const i = doc.features.findIndex(f => f.id === mode.f.id); return i < 0 ? end() : i; } return end(); };
const end = () => doc.rollback ?? doc.features.length;
function rebuild() { return new Promise(r => { waiters.push(r); if (busy) again = true; else run(); }); }
async function run() {
  if (!ready) return; if (isAsm()) return runAsm(); busy = true; again = false; const w = waiters; waiters = []; $('stmsg').textContent = 'Wird berechnet …';
  const m = mode, pv = m?.kind === 'sketch' ? { ...byId(m.id), sk: undefined } : m?.kind === 'feat' ? m.f : null;
  try {
    const r = await kernel.call('build', { features: doc.features.slice(0, upto()), preview: pv });
    if (mode === m) {
      res = r; view.ghost = m?.kind === 'sketch'; view.color = doc.color || MATS[doc.material][2]; view.setModel(r); view.setPreview(m?.kind === 'feat' ? r.preview : null);
      if (m?.kind === 'feat') { m.err = r.preview?.error; m.frame = r.preview?.frame; }
      if (m?.kind === 'sketch' && r.preview?.frame) { const first = !ed.on; if (first) { ed.begin(byId(m.id).sk, r.preview.frame); lookAt(); } ed.f = r.preview.frame; }
      else if (m?.kind === 'sketch' && r.preview?.error && !ed.on) { toast(r.preview.error); leave(); }
      reselect(); scene();
    }
    $('stmsg').textContent = 'Bereit';
  } catch (e) { $('stmsg').textContent = 'Fehler'; toast(e.message); }
  busy = false; w.forEach(f => f()); ui(); if (again) run();
}
function reselect() { if (isAsm()) { selection = selection.filter(s => s.k === 'comp' ? compOf(s.id) : res.topo?.[s.k + 's']?.[s.i]?.cid === s.ref?.cid); hover = null; view.setMarks('hov', [], 0); return; } const n = { face: res.topo?.faces, edge: res.topo?.edges }; selection = selection.filter(s => !n[s.k] ? !['face', 'edge'].includes(s.k) : n[s.k][s.i] && Math.hypot(...n[s.k][s.i].c.map((x, i) => x - s.ref.c[i])) < 1e-3); hover = null; view.setMarks('hov', [], 0); }
const mkRef = p => p.k === 'face' || p.k === 'edge' ? { k: p.k, i: p.i, ref: { ...res.topo[p.k + 's'][p.i], count: res.topo[p.k + 's'].length } } : p;

/* ---------- Szene ---------- */
const picksIn = () => mode?.kind === 'feat' ? F[mode.f.type].fl.filter(x => x.t === 'pick' && (!x.show || x.show(mode.f))) : [];
function markItems() {
  if (mode?.panel) return mode.marks ? mode.marks() : [];
  if (isAsm()) { const T = res.topo; if (!T) return []; if (mode?.kind === 'mate') return [mode.m.a, mode.m.b].filter(Boolean).map(r => { try { const i = T[r.k + 's'].findIndex(t => t.cid === r.c && t.loc.i === locOf(r)); return { k: r.k, i }; } catch { return { k: '', i: -1 }; } }); return selection.flatMap(s => s.k === 'comp' ? T.faces.filter(t => t.cid === s.id).map(t => ({ k: 'face', i: t.i })) : [s]); }
  if (mode?.kind !== 'feat') return selection; const L = res.topo || { faces: [], edges: [] }, out = [];
  for (const p of picksIn()) for (const v of [].concat(mode.f[p.k] ?? [])) { const k = p.acc[0] === 'edge' ? 'edge' : p.acc[0] === 'face' ? 'face' : v?.k, r = v?.ref || v; if (k === 'edge' || k === 'face') { const i = L[k + 's'].findIndex(x => x.type === r.type && Math.hypot(...x.c.map((q, j) => q - r.c[j])) < 1e-3); if (i >= 0) out.push({ k, i }); } }
  return out;
}
function scene() {
  view.setMarks('sel', markItems(), view.dark ? 0x5c9bff : 0x1c66e0);
  if (isAsm()) { view.setPlanes([]); view.setSketches([]); view.dirty = true; return; }
  const wantP = box?.acc?.includes('plane') || mode?.kind === 'plane', on = r => selection.some(s => s.k === r.k && (s.v === r.v && s.id === r.id)) || (mode?.kind === 'feat' && picksIn().some(p => { const v = mode.f[p.k]; return v && v.k === r.k && v.k !== 'face' && v.v === r.v && v.id === r.id && p.acc[0] === 'plane'; }));
  const P = [], add = (ref, name, f) => { const o = on(ref); if (o || wantP || ((showPlanes || !res.mesh) && !ed.on) || (ref.k === 'feat' && byId(ref.id)?.shown)) P.push({ ref, name, f, on: o }); };
  for (const v in STD) add({ k: 'std', v }, STD[v].name, STD[v].f); for (const f of doc.features) if (f.type === 'plane' && res.frames[f.id]) add({ k: 'feat', id: f.id }, f.name, res.frames[f.id]);
  if (mode?.kind === 'feat' && mode.f.type === 'plane' && mode.frame) P.push({ ref: { k: 'none' }, name: 'Vorschau', f: mode.frame, on: true });
  view.setPlanes(P);
  const L = []; for (const f of doc.features) if (f.type === 'sketch' && res.frames[f.id] && f.id !== mode?.id) {
    const s = selection.some(x => x.id === f.id) || (mode?.kind === 'feat' && refsOf(mode.f).includes(f.id)); if (!s && !(f.shown ?? !consumer(f.id))) continue;
    const a = [], fr = res.frames[f.id], P3 = p => [0, 1, 2].map(i => fr.o[i] + fr.x[i] * p[0] + fr.y[i] * p[1]); for (const e of Object.values(f.sk.ents)) { if (e.t === 'point') { const p = f.sk.pts[e.a], d = view.mmpx * 5; a.push(...P3([p[0] - d, p[1]]), ...P3([p[0] + d, p[1]]), ...P3([p[0], p[1] - d]), ...P3([p[0], p[1] + d])); continue; } if (e.c && !s) continue; const q = poly(f.sk, e); for (let i = 1; i < q.length; i++) a.push(...P3(q[i - 1]), ...P3(q[i])); }
    L.push({ arr: a, color: s ? (view.dark ? 0x5c9bff : 0x1c66e0) : view.dark ? 0xb7bec8 : 0x4b5563, w: s ? 3 : 1.6 });
  }
  view.setSketches(L); view.dirty = true;
}
const colors = () => view.dark ? { def: '#f2f4f7', under: '#6ea5ff', sel: '#ffc04a', hov: '#ffd98f', dim: '#c3cad4', rel: '#2f8f4e', err: '#ff6b5e', guide: '#8b95a3', paper: 'rgba(38,42,49,.9)', fill: 'rgba(110,165,255,.13)', tip: '#eceef1', tipInk: '#1b1f24' } : { def: '#15181c', under: '#1c57d8', sel: '#c47600', hov: '#e29a1c', dim: '#3f4752', rel: '#2f8f4e', err: '#d3261a', guide: '#7a8593', paper: 'rgba(255,255,255,.88)', fill: 'rgba(28,102,224,.09)', tip: '#23272d', tipInk: '#fff' };
function overlay() {
  const c = $('ov'), d = Math.min(2, devicePixelRatio), W = view.w, H = view.ht; if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
  const g = c.getContext('2d'), C = colors(); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = 'round';
  g.font = '500 13px "Segoe UI",system-ui,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
  if (!ed.on) for (const p of view.planes) { const R = view.planeR, q = view.project([0, 1, 2].map(i => p.f.o[i] - p.f.x[i] * R + p.f.y[i] * R)); g.fillStyle = p.on ? C.sel : C.guide; g.fillText(p.name, q[0] + 6, q[1] + 5); }
  if (ed.on && doc) ed.draw(g, C);
  // Achsenkreuz
  const o = [46, H - 46], ax = [['X', '#d63a2f', [1, 0, 0]], ['Y', '#2b9a3e', [0, 1, 0]], ['Z', '#2b63d9', [0, 0, 1]]].map(([n, col, v]) => { const a = view.tgt.clone(), q = a.set(...v).applyQuaternion(view.q.clone().invert()); return { n, col, x: q.x, y: -q.y, z: q.z }; }).sort((a, b) => a.z - b.z);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 13px "Segoe UI",system-ui,sans-serif'; for (const a of ax) { g.strokeStyle = g.fillStyle = a.col; g.lineWidth = 3; g.beginPath(); g.moveTo(...o); g.lineTo(o[0] + a.x * 27, o[1] + a.y * 27); g.stroke(); g.fillText(a.n, o[0] + a.x * 38, o[1] + a.y * 38); }
}
function lookAt() { if (!ed.on && !ed.f) return; const s = ed.sk, f = ed.f, pts = [...Object.values(s?.pts || {}), ...Object.values(s?.ents || {}).flatMap(e => poly(s, e))].map(p => [0, 1, 2].map(i => f.o[i] + f.x[i] * p[0] + f.y[i] * p[1])); view.face(f, [...(view.box ? view.corners() : []), ...(pts.length > 1 ? pts : []), ...(view.box || pts.length > 1 ? [] : [[0, 0, 0], ...[[60, 40], [-60, -40]].map(p => [0, 1, 2].map(i => f.o[i] + f.x[i] * p[0] + f.y[i] * p[1]))])]); }

/* ---------- Befehle ---------- */
function leave() { const m = mode; mode = null; m?.stop?.(); ed.end(); box = null; $('stxy').textContent = ''; $('ask').hidden = true; }
function startSketch() {
  if (!ready || isAsm()) return; const s = selection.find(x => ['std', 'face'].includes(x.k) || (x.k === 'feat' && byId(x.id)?.type === 'plane'));
  if (s) return sketchOn(s); if (mode?.kind === 'sketch') return exitSketch(true); if (mode) cancel(); mode = { kind: 'plane' }; scene(); ui();
}
function sketchOn(p) {
  if (p.k === 'face' && p.ref.type !== 'PLANE') return toast('Zum Skizzieren eine ebene Fläche wählen.');
  if (doc.rollback != null && doc.rollback >= doc.features.length) delete doc.rollback; const before = hist[hi], f = { id: nextId(), type: 'sketch', name: autoName('Skizze'), plane: p.k === 'face' ? { k: 'face', ref: p.ref } : p.k === 'std' ? { k: 'std', v: p.v } : { k: 'feat', id: p.id }, sk: newSketch() };
  insert(f); selection = []; hist = hist.slice(0, hi + 1); hist.push(JSON.stringify(doc)); hi++; mode = { kind: 'sketch', id: f.id, base: hi, before, fresh: true }; tab = 'sk'; rebuild();
}
const insert = f => { const i = end(); doc.features.splice(i, 0, f); if (doc.rollback != null) doc.rollback++; };
const autoName = b => { let i = 1; while (doc.features.some(f => f.name === b + i)) i++; return b + i; };
function editSketch(id) { if (mode) leave(); selection = []; mode = { kind: 'sketch', id, base: hi, before: hist[hi] }; tab = 'sk'; rebuild(); }
function exitSketch(ok) {
  const m = mode, f = byId(m.id), empty = !Object.keys(f.sk.ents).length; leave(); tab = 'feat';
  if (!ok || (m.fresh && empty)) { doc = JSON.parse(m.before); hist = hist.slice(0, m.fresh ? m.base : m.base + 1); hi = hist.length - 1; save(); } else { selection = [{ k: 'feat', id: m.id }]; }
  rebuild().then(() => { if (ok && !empty) view.orient('iso'); });
}
const MECH = ['gear', 'thread', 'sheet', 'flange', 'frame'];
function startFeat(type, op) {
  if (!ready || isAsm()) return; if (mode?.kind === 'sketch') { const id = mode.id, empty = !Object.keys(byId(id).sk.ents).length; leave(); tab = MECH.includes(type) ? 'mech' : 'feat'; if (empty) { doc.features = doc.features.filter(f => f.id !== id); commit(); } else selection = [{ k: 'feat', id }]; view.orient('iso'); } else if (mode) cancel(true);
  const f = { id: nextId(), type, ...F[type].d(), ...(op && { op }) }, sks = doc.features.slice(0, end()).filter(x => x.type === 'sketch'), S = selection.map(s => s.k === 'feat' ? byId(s.id) : null).filter(x => x?.type === 'sketch'), free = sks.filter(s => !consumer(s.id)), first = S[0] || free.at(-1);
  if ('fl' in F[type] && F[type].fl[0].k === 'sketch') { if (!first) { toast(type === 'hole' ? 'Zuerst eine Skizze mit Punkten auf der Fläche anlegen.' : 'Zuerst eine Skizze anlegen: Ebene oder Fläche wählen.'); selection = []; return startSketch(); } f.sketch = type === 'sweep' ? (S[0] || free.at(-2) || first).id : first.id; if (type === 'sweep') { const p = S[1] || free.at(-1); if (p && p.id !== f.sketch) f.path = p.id; } }
  if (type === 'extrude' && op === 'cut' && byId(f.sketch).plane.k === 'face') f.flip = true;
  if (type === 'revolve' && !Object.values(byId(f.sketch).sk.ents).some(e => e.t === 'line' && e.c)) f.axis = 'y';
  if (type === 'loft') f.sketches = (S.length > 1 ? S : free.slice(-2)).map(s => s.id);
  if (type === 'fillet' || type === 'chamfer') f.edges = selection.filter(s => s.k === 'edge').map(s => s.ref); if (type === 'shell' || type === 'draft') f.faces = selection.filter(s => s.k === 'face').map(s => s.ref);
  if (['lpattern', 'cpattern', 'mirror'].includes(type)) f.feats = selection.filter(s => s.k === 'feat' && res.toolIds?.includes(s.id)).map(s => s.id);
  const pl = selection.find(s => s.k === 'std' || s.k === 'face' || byId(s.id)?.type === 'plane'); if (type === 'plane' && pl) f.base = toPlane(pl); if ((type === 'mirror' || type === 'text' || (type === 'draft' && pl?.k !== 'face')) && pl) f.plane = toPlane(pl);
  if (type === 'gear' && pl) f.plane = toPlane(pl); if (type === 'flange') f.edges = selection.filter(s => s.k === 'edge').map(s => s.ref); if (type === 'thread') { const s = selection.find(s => s.k === 'face' && s.ref.type === 'CYLINDRE'); if (s) { f.face = s.ref; thrSize(f); } }
  if (type === 'frame') f.sketches = (S.length ? S : free).filter(s => Object.values(s.sk.ents).some(e => e.t === 'line' && !e.c)).map(s => s.id);
  open(f, true);
}
/** Gewindegröße aus dem Durchmesser raten: Kernloch oder Bolzen. */
function thrSize(f) { const d = 2 * f.face.r, L = Object.keys(PITCH), k = L.find(q => Math.abs(d - (HOLES[q]?.[4] ?? 0)) < .11) || L.find(q => Math.abs(d - +q.slice(1)) < .06); f.size = k || 'frei'; if (k) f.p = PITCH[k]; else f.p = f.p || 1; f.d ??= Math.round((d + 1.0825 * f.p) * 10) / 10; }
const toPlane = s => s.k === 'face' ? { k: 'face', ref: s.ref } : s.k === 'std' ? { k: 'std', v: s.v } : { k: 'feat', id: s.id };
function open(f, isNew) { selection = []; mode = { kind: 'feat', f: { ...F[f.type].d?.(), ...clone(f) }, isNew }; const ps = picksIn(); box = ps.find(p => { const v = f[p.k]; return !v || (Array.isArray(v) && !v.length); }) || ps[0] || null; rebuild(); }
function editFeat(id) { const f = byId(id); if (f.type === 'sketch') return editSketch(id); if (f.type === 'import') return; if (mode) leave(); open(f, false); }
async function accept() {
  const m = mode; if (m?.kind !== 'feat') return; await rebuild(); if (mode !== m) return; if (m.err) return toast(m.err);
  if (m.isNew) { m.f.name = autoName(val(F[m.f.type].s || F[m.f.type].n, m.f)); insert(m.f); } else doc.features[doc.features.findIndex(f => f.id === m.f.id)] = m.f; leave(); commit();
}
function cancel(quiet) { if (mode?.kind === 'sketch') return exitSketch(false); if (mode?.kind === 'mate') { doc.comps = mode.old.comps; doc.mates = mode.old.mates; } leave(); if (!quiet) rebuild(); }
function del(ids) {
  const gone = new Set(ids); let grew = true; while (grew) { grew = false; for (const f of doc.features) if (!gone.has(f.id) && refsOf(f).some(r => gone.has(r))) { if (f.feats && !gone.has(f.sketch) && f.feats.some(x => !gone.has(x)) && !gone.has(f.plane?.id)) f.feats = f.feats.filter(x => !gone.has(x)); else { gone.add(f.id); grew = true; } } }
  const n = gone.size - ids.length; doc.features = doc.features.filter(f => !gone.has(f.id)); delete doc.rollback; selection = []; commit(); if (n) toast(`${n} abhängige${n > 1 ? ' Features' : 's Feature'} mit gelöscht. Strg+Z macht es rückgängig.`);
}
function move(id, d) {
  const i = doc.features.findIndex(f => f.id === id), j = i + d, a = doc.features[i], b = doc.features[j]; if (!b) return; if (d < 0 ? refsOf(a).includes(b.id) : refsOf(b).includes(a.id)) return toast('Nicht möglich: Die beiden Features hängen voneinander ab.'); doc.features.splice(i, 1); doc.features.splice(j, 0, a); commit();
}

/* ---------- Auswahl ---------- */
const same = (a, b) => a.k === b.k && a.i === b.i && a.v === b.v && a.id === b.id;
function choose(p, ctrl) {
  if (mode?.panel) return mode.choose?.(p);
  if (mode?.kind === 'mate') return p && p.k !== 'comp' && matePick(p);
  if (mode?.kind === 'plane') { if (!p) return; const q = mkRef(p); if (q.k === 'feat' && byId(q.id)?.type !== 'plane') return; if (q.k === 'edge') return; mode = null; return sketchOn(q); }
  if (mode?.kind === 'feat') return p && give(mkRef(p));
  if (!p) { if (!ctrl) selection = []; } else { const q = mkRef(p), i = selection.findIndex(s => same(s, q)); if (ctrl) i < 0 ? selection.push(q) : selection.splice(i, 1); else selection = [q]; } scene(); ui();
}
function fits(b, p) {
  const f = p.k === 'feat' ? byId(p.id) : null; if (f && f.id === mode.f.id) return undefined;
  for (const a of b.acc) {
    if (a === 'edge' && p.k === 'edge') return p.ref; if (a === 'face' && p.k === 'face') return p.ref; if (a === 'sketch' && f?.type === 'sketch') return f.id; if (a === 'feat' && f && res.toolIds?.includes(f.id)) return f.id;
    if (a === 'plane' && (p.k === 'std' || f?.type === 'plane' || (p.k === 'face' && p.ref.type === 'PLANE'))) return toPlane(p); if (a === 'axis' && p.k === 'edge') return { k: 'edge', ref: p.ref }; if (a === 'axis' && p.k === 'axis') return { k: 'std', v: p.v };
  }
}
function give(p) {
  const L = picksIn(), b = [box, ...L].find(b => b && L.includes(b) && fits(b, p) !== undefined); if (!b) return toast('Dieses Element passt hier nicht.'); const v = fits(b, p), f = mode.f; box = b;
  if (b.one) { f[b.k] = v; if (f.type === 'thread') thrSize(f); } else { const a = f[b.k] ||= [], i = a.findIndex(x => typeof x === 'string' ? x === v : x.type === v.type && Math.hypot(...x.c.map((q, j) => q - v.c[j])) < 1e-3); i < 0 ? a.push(v) : a.splice(i, 1); }
  if (b.one) { const nx = L.find(q => q !== b && (!f[q.k] || (Array.isArray(f[q.k]) && !f[q.k].length))); if (nx) box = nx; } rebuild(); scene(); ui();
}
const want = k => { if (mode?.panel) return mode.want ? mode.want(k) : false; if (mode?.kind === 'plane') return k !== 'edge'; if (mode?.kind === 'feat') { const a = picksIn().flatMap(p => p.acc); return k === 'edge' ? a.includes('edge') || a.includes('axis') : k === 'face' ? a.includes('face') || a.includes('plane') : a.includes('plane'); } return true; };
function setHover(p) { if (!p && !hover || p && hover && same(p, hover)) return; hover = p; view.setMarks('hov', p ? [p] : [], 0xf2a51e); $('gl').style.cursor = p ? 'pointer' : ''; }

/* ---------- Maus und Tastatur ---------- */
const cv = $('gl'); let ptr = null, touches = new Map(), mvQ = null;
const E = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, ctrl: e.ctrlKey || e.metaKey || e.shiftKey, b: e.button }; };
cv.addEventListener('pointerdown', e => {
  hideMenu(); document.activeElement?.blur?.(); if (!ready) return; cv.setPointerCapture(e.pointerId); const q = E(e); touches.set(e.pointerId, q); view.anim = null; if (touches.size === 2) { ptr = { act: 'pinch' }; ed.drag = ed.boxSel = null; return; }
  const grab = e.button === 0 && isAsm() && !expl && (!mode || mode.kind === 'mate') ? view.pick(q.x, q.y, k => k === 'face') : null;
  const nav = e.button === 1 || e.button === 2; let act = 'click'; if (nav) act = e.ctrlKey ? 'pan' : e.shiftKey ? 'zoom' : e.button === 2 && tools.G.on && gestures() ? 'gest' : 'orbit'; else if (ed.on) { act = 'sk'; ed.down(q); } ptr = { act, x: q.x, y: q.y, sx: q.x, sy: q.y, b: e.button, moved: false, comp: grab && !compOf(res.topo.faces[grab.i].cid)?.fixed ? res.topo.faces[grab.i].cid : null }; if (e.button === 1) e.preventDefault();
});
cv.addEventListener('pointermove', e => {
  const q = E(e); if (ptr?.act === 'pinch') { const o = [...touches.values()], a = o[0], b = o[1]; touches.set(e.pointerId, q); const n = [...touches.values()]; if (n.length === 2) { const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y); view.zoom(d(a, b) / d(...n), (n[0].x + n[1].x) / 2, (n[0].y + n[1].y) / 2); view.pan((n[0].x + n[1].x - a.x - b.x) / 2, (n[0].y + n[1].y - a.y - b.y) / 2); } return; }
  if (touches.has(e.pointerId)) touches.set(e.pointerId, q);
  if (ptr) {
    const dx = q.x - ptr.x, dy = q.y - ptr.y; if (!ptr.moved && Math.hypot(q.x - ptr.sx, q.y - ptr.sy) > 4) { ptr.moved = true; if (ptr.act === 'click') { ptr.act = ptr.comp ? 'comp' : 'orbit'; setHover(null); if (ptr.comp) { ptr.t0 = compOf(ptr.comp).t.slice(); if (!mode) { selection = [{ k: 'comp', id: ptr.comp }]; ui(); } } } }
    if (ptr.act === 'gest') { if (ptr.moved) { if (!tools.gest.active) { setHover(null); tools.gest.start(e.clientX - dx, e.clientY - dy, gestures()); } tools.gest.move(e.clientX, e.clientY); } return; }
    if (ptr.act === 'comp') { ptr.q = q; if (!ptr.raf) { const P = ptr; P.raf = requestAnimationFrame(() => { P.raf = 0; dragComp(P); }); } return; }
    if (ptr.moved && ptr.act !== 'sk' && ptr.act !== 'click') { ptr.act === 'pan' ? view.pan(dx, dy) : ptr.act === 'zoom' ? view.zoom(Math.exp(dy * .008)) : view.orbit(dx, dy); }
    if (ptr.act !== 'click' || ptr.moved) { ptr.x = q.x; ptr.y = q.y; } if (ptr.act !== 'sk') return;
  }
  if (!mvQ) requestAnimationFrame(() => { const p = mvQ; mvQ = null; if (!ready) return; if (ed.on) ed.move(p); else if (!ptr) setHover(view.pick(p.x, p.y, want)); }); mvQ = q;
});
const upH = e => {
  touches.delete(e.pointerId); const p = ptr, q = E(e); if (p?.act === 'pinch') { if (!touches.size) ptr = null; return; } ptr = null; if (tools.gest.active) return tools.gest.end(e.type !== 'pointercancel'); if (!p || e.type === 'pointercancel') { ed.drag = ed.boxSel = null; return; }
  if (p.act === 'sk') { if (mvQ) { ed.move(mvQ); } return ed.up(q); } if (p.act === 'comp') { cancelAnimationFrame(p.raf); p.q = q; dragComp(p); if (mode?.kind === 'mate') mode.base.comps = clone(doc.comps); else commit(); return; } if (p.moved) return;
  if (p.b === 2) return ctxMenu(e, q); if (p.act === 'click') choose(view.pick(q.x, q.y, want), q.ctrl);
};
cv.addEventListener('pointerup', upH); cv.addEventListener('pointercancel', upH); cv.addEventListener('pointerleave', () => { if (!ptr) setHover(null); }); cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); const q = E(e); view.anim = null; view.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaMode ? e.deltaY * 20 : e.deltaY)) * .0022), q.x, q.y); }, { passive: false });
cv.addEventListener('dblclick', e => { const q = E(e); if (ed.on) return ed.dbl(q); });
addEventListener('keydown', e => {
  if (e.target.matches('input,select')) return; if (!$('modal').hidden) { if (e.key === 'Escape') closeModal(); return; } if (!doc) return; const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, go = f => { e.preventDefault(); f(); };
  if (c) { if (k === 'z') return go(() => travel(e.shiftKey ? 1 : -1)); if (k === 'y') return go(() => travel(1)); if (k === 's') return go(saveFile); if (k === 'o') return go(() => $('fopen').click()); return; } if (e.altKey) return;
  if (k === 'escape' && tools.gest.active) return tools.gest.end(false); if (k === 'escape') return ed.on ? ed.esc() : mode ? cancel() : (hideMenu(), choose(null)); if (k === 'enter') { if (e.target.closest('button')) return; if (mode?.kind === 'feat') return accept(); if (mode?.kind === 'mate') return mateOk(); if (mode?.ok) return mode.ok(); if (ed.on) { if (ed.st) return ed.esc(); return; } } if (k === 'delete' || k === 'backspace') { if (ed.on) return ed.del(); const ids = selection.filter(s => s.k === 'feat').map(s => s.id); if (ids.length && !mode) del(ids); if (isAsm() && !mode) delComps(); return; }
  const o = { 1: 'front', 2: 'back', 3: 'left', 4: 'right', 5: 'top', 6: 'bottom', 7: 'iso' }[k]; if (o) return view.orient(o); if (k === 'f') return view.fit(); if (k === 'n') return normalTo(); if (k === 'h') return help();
  if (ed.on) { const t = { v: 'select', l: 'line', m: 'cline', r: 'rect', z: 'crect', c: 'circle', a: 'arc3', g: 'poly', o: 'slot', p: 'point', d: 'dim', t: 'trim', u: 'sfillet', k: 'convert', b: 'spline', w: 'offset' }[k]; if (t) ed.setTool(t); else if (k === 'x') ed.toggleConstr(); return; }
  if (mode) return; if (isAsm()) { const f = { m: () => startMate(), i: insertDlg }[k]; if (f) f(); return; } const f = { s: startSketch, e: () => startFeat('extrude', 'add'), c: () => startFeat('extrude', 'cut'), r: () => startFeat('fillet'), b: () => startFeat('hole') }[k]; if (f) f();
});
function normalTo() { if (ed.on) return lookAt(); const s = selection.find(s => s.k === 'std' || s.k === 'face' || res.frames[s.id]); if (!s) return toast('Zuerst eine Ebene, Fläche oder Skizze wählen.'); let f = s.k === 'std' ? STD[s.v].f : s.k === 'feat' ? res.frames[s.id] : null; if (!f) { const n = s.ref.n; f = { n, y: Math.abs(n[1]) > .9 ? [0, 0, -Math.sign(n[1])] : [0, 1, 0] }; } view.face(f); }

/** Acht Befehle im Ring, im Uhrzeigersinn ab oben. */
function gestures() {
  const v = [['fit', 'Einpassen', () => view.fit()], ['orient', 'Isometrisch', () => view.orient('iso')]], go = (ic, l, t) => [ic, l, () => ed.setTool(t)];
  if (ed.on) return [go('dim', 'Bemaßen', 'dim'), go('line', 'Linie', 'line'), go('crect', 'Rechteck', 'crect'), go('circle', 'Kreis', 'circle'), ['ok', 'Skizze fertig', () => exitSketch(true)], go('arc3', 'Bogen', 'arc3'), go('trim', 'Trimmen', 'trim'), go('select', 'Auswählen', 'select')];
  if (mode) return null; if (isAsm()) return [['insert', 'Teil einfügen', insertDlg], ['screw', 'Normteil', () => toolDlg(insertPart)], ['mate', 'Verknüpfen', () => startMate()], ['clash', 'Kollision', () => has() && clashDlg()], v[0], v[1], ['motion', 'Bewegung', tools.motion], ['explode', 'Explosion', explode]];
  const f = (ic, l, t, op) => [ic, l, () => has() || op === 'add' ? startFeat(t, op) : toast('Zuerst einen Körper anlegen.')]; return [['sketch', 'Skizze', startSketch], f('extrude', 'Aufsatz', 'extrude', 'add'), f('fillet', 'Verrundung', 'fillet'), f('hole', 'Bohrung', 'hole'), v[0], v[1], f('cut', 'Schnitt', 'extrude', 'cut'), ['measure', 'Messen', measure]];
}
const explode = () => { if (mode) return; expl = expl ? 0 : .8; refreshAsm(); view.fit(); ui(); }, measure = () => { if (mode) return toast('Zuerst den aktuellen Befehl abschließen.'); if (!has()) return; mode = { kind: 'measure' }; ui(); };

/* ---------- Oberfläche ---------- */
const B = (ic, label, fn, o = {}) => ({ ic, label, fn, ...o }), T = (t, ic, label, key) => B(ic, label, () => ed.setTool(t), { on: () => ed.on && ed.tool === t, dis: () => !ed.on, key });
const has = () => !!res.mesh, part = () => !isAsm();
const Dp = { dis: () => !has() }, FB = (ic, l, t, op, o) => B(ic, l, () => startFeat(t, op), o);
const TABS = {
  asm: ['Baugruppe', [[B('insert', 'Teil einfügen', insertDlg, { key: 'I' }), B('screw', 'Normteil einfügen', () => toolDlg(insertPart))], [B('mate', 'Verknüpfung', () => startMate(), { key: 'M', dis: () => doc.comps.length < 2, on: () => mode?.kind === 'mate' }), [B('copy', 'Kopieren', copyComps, { dis: () => !selComps().length }), B('part', 'Teil bearbeiten', () => editPart(selComps()[0].pid), { dis: () => selComps().length !== 1 }), B('rot', 'Um 90° drehen', e => { const c = selComps()[0]; menuAt(e, rotItems(c)); }, { dis: () => selComps().length !== 1 || selComps()[0].fixed })]], [B('motion', 'Bewegung', () => tools.motion(), { ...Dp, on: () => mode?.kind === 'motion' }), B('explode', 'Explosions-ansicht', explode, { ...Dp, on: () => !!expl }), B('clash', 'Kollision prüfen', clashDlg, Dp), B('bom', 'Stückliste', bomDlg, Dp)]]],
  feat: ['Features', [[B('sketch', 'Skizze', startSketch, { key: 'S', on: () => ed.on })], [FB('extrude', 'Aufsatz austragen', 'extrude', 'add', { key: 'E' }), [FB('revolve', 'Aufsatz rotieren', 'revolve', 'add'), FB('sweep', 'Aufsatz Pfad', 'sweep', 'add'), FB('loft', 'Aufsatz ausformen', 'loft', 'add')]], [FB('cut', 'Schnitt austragen', 'extrude', 'cut', { key: 'C', ...Dp }), FB('hole', 'Bohrungs-assistent', 'hole', null, { key: 'B', ...Dp }), [FB('revcut', 'Schnitt rotieren', 'revolve', 'cut', Dp), FB('sweep', 'Schnitt Pfad', 'sweep', 'cut', Dp), FB('loft', 'Schnitt ausformen', 'loft', 'cut', Dp)]], [FB('fillet', 'Verrundung', 'fillet', null, { key: 'R', ...Dp }), [FB('chamfer', 'Fase', 'chamfer', null, Dp), FB('shell', 'Wandung', 'shell', null, Dp), FB('draft', 'Formschräge', 'draft', null, Dp)]], [[FB('lpattern', 'Lineares Muster', 'lpattern', null, Dp), FB('cpattern', 'Kreismuster', 'cpattern', null, Dp), FB('mirror', 'Spiegeln', 'mirror', null, Dp)]], [[FB('plane', 'Referenzebene', 'plane'), FB('text', 'Text', 'text'), FB('scale', 'Skalieren', 'scale', null, Dp)]], [[B('vars', 'Variablen', varDlg), B('cfg', 'Konfigurationen', cfgDlg), B('material', 'Material', matDlg)]]]],
  sk: ['Skizze', [[B('sketch', () => ed.on ? 'Skizze beenden' : 'Skizze', () => ed.on ? exitSketch(true) : startSketch(), { on: () => ed.on }), T('dim', 'dim', 'Bemaßen', 'D')], [T('select', 'select', 'Auswählen', 'V')], [T('line', 'line', 'Linie', 'L'), T('circle', 'circle', 'Kreis', 'C'), [T('rect', 'rect', 'Rechteck', 'R'), T('crect', 'crect', 'Rechteck Mitte', 'Z'), T('cline', 'cline', 'Mittellinie', 'M')], [T('arc3', 'arc3', 'Bogen 3 Punkte', 'A'), T('arc', 'arc', 'Bogen Mitte'), T('spline', 'spline', 'Spline', 'B')], [T('poly', 'poly', 'Vieleck', 'G'), T('slot', 'slot', 'Langloch', 'O'), T('point', 'point', 'Punkt', 'P')]], [T('trim', 'trim', 'Trimmen', 'T'), [T('sfillet', 'sfillet', 'Ecke runden', 'U'), T('offset', 'offset', 'Offset', 'W'), T('convert', 'convert', 'Kante übernehmen', 'K')], [B('smirror', 'Elemente spiegeln', () => ed.mirror(), { dis: () => !ed.on }), B('constr', 'Konstruktion', () => ed.toggleConstr(), { key: 'X', dis: () => !ed.on, on: () => ed.on && ed.opt.constr }), B('vars', 'Variablen', varDlg)]]]],
  mech: ['Blech und Mechanik', [[FB('gear', 'Zahnrad', 'gear'), FB('thread', 'Echtes Gewinde', 'thread', null, Dp)], [FB('sheet', 'Basisblech', 'sheet'), FB('flange', 'Lasche', 'flange', null, { dis: () => !res.sheet }), [B('unfold', 'Abwicklung', () => tools.unfold(), { dis: () => !has() || !!mode }), B('contour', 'Fläche als DXF', () => tools.faceDXF(), { dis: () => !has() || !!mode })]], [FB('frame', 'Rahmen aus Profilen', 'frame'), B('cutlist', 'Zuschnitt-liste', () => tools.cutList(), { dis: () => !res.cut || !!mode })]]],
  eval: ['Auswerten', [[B('measure', 'Messen', measure, { on: () => mode?.kind === 'measure', dis: () => !has() }), B('mass', 'Masse-eigenschaften', massDlg, { dis: () => !has() }), B('section', 'Schnittansicht', toggleClip, { on: () => !!clip, dis: () => !has() })], [B('material', 'Material', matDlg, { if: part }), B('drawing', 'Zeichnung ableiten', () => tools.drawing(), { dis: () => !has() || !!mode }), B('export', 'Exportieren', expDlg, { dis: () => !has() || !!mode })], [B('print', 'Druck-prüfung', () => tools.print(), { if: part, on: () => mode?.kind === 'print', ...Dp }), B('fem', 'Belastungs-test', () => tools.fem(), { if: part, on: () => mode?.kind === 'fem', ...Dp }), B('photo', 'Foto-Ansicht', () => tools.photo(), { on: () => mode?.kind === 'photo', ...Dp })]]],
};
const btn = (b, s) => h('button', { title: val(b.label).replace(/-(?=[a-zäöü])/, '') + (b.key ? ` (${b.key})` : ''), class: b.on?.() ? 'on' : null, disabled: !!b.dis?.() || !ready, onclick: b.fn, html: icon(b.ic, s) }, ...(s > 22 ? [h('span', {}, val(b.label).replace(/-(?=[a-zäöü])/, '\u00ad'))] : []));
let uiQ, held = false; function ui() { if (uiQ) return; uiQ = requestAnimationFrame(() => { uiQ = 0; if (held) held = 2; else if (doc) paint(); }); }
// Solange eine Schaltfläche gedrückt ist, nicht neu zeichnen: sonst verschwindet sie vor dem Loslassen und der Klick geht verloren.
const release = () => { if (!held) return; const p = held === 2; held = false; if (p) ui(); };
addEventListener('pointerdown', e => { if (e.target.closest?.('button')) held = held || true; }, true); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => setTimeout(release), true); addEventListener('pointermove', e => { if (held && !e.buttons) release(); }, true); addEventListener('blur', release);
function paint() {
  const rs = $('ribbon').scrollLeft; $('ribbon').replaceChildren(...TABS[tab][1].map(g => h('div', { class: 'grp' }, ...g.filter(b => !b.if || b.if()).map(b => Array.isArray(b) ? h('div', { class: 'col' }, ...b.map(x => btn(x, 23))) : btn(b, 28))))); $('ribbon').scrollLeft = rs;
  $('tabs').replaceChildren(...Object.entries(TABS).filter(([k]) => isAsm() ? k === 'asm' || k === 'eval' : k !== 'asm').map(([k, t]) => h('button', { role: 'tab', class: k === tab ? 'on' : null, 'aria-selected': String(k === tab), onclick: () => { tab = k; ui(); } }, t[0])));
  $('docname').textContent = (parent ? parent.doc.name + ' › ' : '') + doc.name;
  const lo = mode?.kind === 'sketch' ? mode.base : 0, tb = (ic, l, fn, dis, txt) => h('button', { title: l, 'aria-label': l, onclick: fn, disabled: dis, html: icon(ic) }, ...(txt ? [h('span', {}, txt)] : []));
  $('file').replaceChildren(tb('new', 'Neu', newDlg, !ready, 'Neu'), tb('words', 'Teil per Text beschreiben', () => tools.textDlg(), !ready, 'Per Text'), tb('open', 'Öffnen: MaxWorks, STEP (Strg+O)', () => $('fopen').click(), !ready, 'Öffnen'), tb('save', 'Speichern (Strg+S)', saveFile, false, 'Speichern'), tb('undo', 'Rückgängig (Strg+Z)', () => travel(-1), hi <= lo || mode?.kind === 'feat' || !!mode?.panel), tb('redo', 'Wiederholen (Strg+Y)', () => travel(1), hi >= hist.length - 1 || mode?.kind === 'feat' || !!mode?.panel));
  $('sys').replaceChildren(...(inst ? [tb('app', 'Als Programm installieren', () => inst(), false, 'Installieren')] : []), tb('help', 'Tastenkürzel und Hilfe (H)', help, false));
  $('hud').replaceChildren(...[B('fit', 'Einpassen', () => view.fit(), { key: 'F' }), B('orient', 'Ausrichtung', e => menuAt(e, [...Object.entries(ORIENT).map(([k, o], i) => ['orient', o[0], () => view.orient(k), String(i + 1)]), null, ['plane', 'Normal auf', normalTo, 'N']])), B('style', 'Darstellung', e => menuAt(e, [['edges', 'Schattiert mit Kanten'], ['shaded', 'Schattiert'], ['hidden', 'Verdeckte Kanten aus'], ['wire', 'Drahtdarstellung']].map(([k, n]) => ['style', n, () => { view.style = k; view.setModel(res); if (mode?.kind === 'feat') view.setPreview(res.preview); scene(); }]))), B('persp', 'Perspektive', () => { view.persp = !view.persp; view.dirty = true; ui(); }, { on: () => view.persp }), B('plane', 'Ebenen einblenden', () => { showPlanes = !showPlanes; scene(); ui(); }, { on: () => showPlanes }), B('section', 'Schnittansicht', toggleClip, { on: () => !!clip })].map(b => btn(b, 20)));
  $('corner').replaceChildren(...(ed.on || mode?.kind === 'feat' || mode?.kind === 'mate' ? [h('button', { class: 'yes', title: 'Übernehmen', html: icon('ok'), onclick: () => ed.on ? exitSketch(true) : mode.kind === 'mate' ? mateOk() : accept() }), h('button', { class: 'nope', title: 'Verwerfen', html: icon('no'), onclick: () => cancel() })] : mode?.kind === 'plane' || mode?.panel ? [h('button', { class: 'nope', title: 'Abbrechen', html: icon('no'), onclick: () => cancel() })] : []));
  $('hint').textContent = !ready ? '' : mode?.panel ? (mode.hintFn ? mode.hintFn() : mode.hint || '') : ed.on ? HINT[ed.tool] : mode?.kind === 'plane' ? 'Ebene oder ebene Fläche zum Skizzieren anklicken.' : mode?.kind === 'mate' ? 'Je eine Fläche oder Kante an zwei Teilen anklicken.' : isAsm() ? (doc.comps.length ? '' : 'Mit „Teil einfügen“ beginnen.') : mode?.kind === 'measure' ? 'Eine oder mit Strg zwei Flächen oder Kanten anklicken.' : !doc.features.length && !mode ? 'Mit „Skizze“ beginnen und eine Ebene anklicken.' : '';
  $('stdof').textContent = ed.on ? (ed.info.dof ? `Unterdefiniert, ${ed.info.dof} Freiheitsgrad${ed.info.dof > 1 ? 'e' : ''}` : 'Voll definiert') : '';
  if (document.activeElement && $('panel').contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox])') && mode && document.activeElement.dataset.live) { const e = $('pmerr'); if (e) e.textContent = mode.err || ''; return; }
  const st = $('side').scrollTop; $('panel').replaceChildren(...(ed.on ? skPanel() : mode?.kind === 'feat' ? featPanel() : mode?.panel ? mode.panel() : mode?.kind === 'measure' ? measPanel() : mode?.kind === 'mate' ? matePanel() : isAsm() ? asmTree() : tree())); $('side').scrollTop = st;
}
/* Baum */
function tree() {
  const out = [], on = r => selection.some(s => same(s, r)), row = (ic, name, ref, o = {}) => h('div', { class: ['row', o.cls, ref && on(ref) && 'on'].filter(Boolean).join(' '), title: o.title, onclick: e => ref && choose(ref, e.ctrlKey || e.metaKey || e.shiftKey), ondblclick: o.dbl, oncontextmenu: e => { e.preventDefault(); o.menu?.(e); }, html: icon(ic, 18) }, h('span', {}, name), ...(o.extra || []));
  if (parent) out.push(h('div', { class: 'sec' }, h('button', { class: 'btn pri', onclick: backToAsm, html: icon('back', 16) }, 'Zurück zur Baugruppe')));
  if (clip) out.push(clipPanel());
  if (doc.configs?.length) out.push(h('div', { class: 'sec' }, selField('cfg_s', 'Konfiguration', Object.fromEntries(doc.configs.map((c, i) => [i, c.n])), String(doc.cfg ?? 0), v => { useCfg(doc, +v); commit(); })));
  const L = [row('part', doc.name, null, { cls: 'root', dbl: renameDoc }), row('material', MATS[doc.material][0], null, { dbl: matDlg, menu: e => menuAt(e, [['material', 'Material ändern', matDlg]]) }), ...Object.entries(STD).map(([v, p]) => row('plane', p.name, { k: 'std', v }, { menu: e => { choose({ k: 'std', v }); menuAt(e, [['sketch', 'Skizze auf Ebene', startSketch], ['orient', 'Normal auf', normalTo]]); } })), row('origin', 'Ursprung', null)];
  const E = end(), bar = () => h('div', { class: 'rb', title: 'Rückstellbalken: ziehen, um das Modell zurückzusetzen', onpointerdown: e => dragBar(e) }), inTree = [], done = new Set();
  const visible = f => f.type === 'sketch' ? f.shown ?? !consumer(f.id) : f.shown;
  const fr = (f, sub) => { const i = doc.features.indexOf(f), er = res.errors[f.id], r = row(fIcon(f), f.name, { k: 'feat', id: f.id }, { cls: [sub && 'sub', f.off_ && 'off', er && 'bad', i >= E && 'after'].filter(Boolean).join(' '), title: er, dbl: () => !mode && editFeat(f.id), menu: e => { if (!on({ k: 'feat', id: f.id })) choose({ k: 'feat', id: f.id }); if (!mode) featMenu(e, f); }, extra: ['sketch', 'plane'].includes(f.type) ? [h('button', { class: 'eye' + (visible(f) ? ' on' : ''), title: 'Ein-/Ausblenden', html: icon('eye', 16), onclick: ev => { ev.stopPropagation(); f.shown = !visible(f); commitQuiet(); } })] : er ? [h('small', {}, 'Fehler')] : [] }); r.dataset.i = i; return r; };
  for (const f of doc.features) { if (f.type === 'sketch' && consumer(f.id)) continue; inTree.push(f); }
  let barred = false; for (const f of inTree) { const subs = [f.sketch, f.path, ...(f.sketches || [])].filter(s => s && !done.has(s)).map(byId).filter(Boolean); if (!barred && doc.features.indexOf(f) >= E) { L.push(bar()); barred = true; } L.push(fr(f)); for (const s of subs) if (consumer(s.id) === f) { done.add(s.id); L.push(fr(s, true)); } } if (!barred) L.push(bar());
  out.push(h('div', { class: 'tree' }, ...L));
  const s = selection.map(info).filter(Boolean); if (s.length) out.push(h('div', { class: 'sec' }, h('h3', {}, 'Auswahl'), ...s.slice(0, 4).map(x => h('div', { class: 'note' }, x))));
  const bad = Object.keys(res.errors).map(byId).filter(Boolean); if (bad.length) out.push(h('div', { class: 'sec' }, h('h3', {}, 'Was ist falsch?'), ...bad.map(f => h('div', { class: 'err' }, f.name + ': ' + res.errors[f.id])))); return out;
}
function commitQuiet() { hist = hist.slice(0, hi + 1); hist.push(JSON.stringify(doc)); hi++; save(); scene(); ui(); }
function dragBar(e) { e.preventDefault(); if (mode) return; const mv = ev => { const r = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.row[data-i]'); document.querySelectorAll('.row[data-i]').forEach(x => x.style.boxShadow = x === r ? 'inset 0 -2px var(--sel)' : ''); mv.r = r; }, up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (mv.r) { const f = doc.features[+mv.r.dataset.i]; roll(f.id); } }; addEventListener('pointermove', mv); addEventListener('pointerup', up); }
function roll(id) { const i = id == null ? doc.features.length : doc.features.findIndex(f => f.id === id) + 1; if (i >= doc.features.length) delete doc.rollback; else doc.rollback = i; selection = []; commit(); }
function featMenu(e, f) {
  const i = doc.features.indexOf(f); menuAt(e, [f.type !== 'import' && [fIcon(f), f.type === 'sketch' ? 'Skizze bearbeiten' : 'Feature bearbeiten', () => editFeat(f.id)], f.sketch && ['sketch', 'Skizze bearbeiten', () => editSketch(f.sketch)], f.type === 'plane' && ['sketch', 'Skizze auf Ebene', startSketch], ['no', f.off_ ? 'Unterdrückung aufheben' : 'Unterdrücken', () => { if (f.off_) delete f.off_; else f.off_ = true; commit(); }], ['new', 'Umbenennen', () => rename(f)], null, ['undo', 'Bis hier zurücksetzen', () => roll(f.id)], doc.rollback != null && ['redo', 'Ans Ende rollen', () => roll()], i > 0 && ['undo', 'Nach oben', () => move(f.id, -1)], i < doc.features.length - 1 && ['redo', 'Nach unten', () => move(f.id, 1)], null, ['no', 'Löschen', () => del(selection.filter(s => s.k === 'feat').map(s => s.id)), 'Entf']].filter(x => x !== false && x !== undefined));
}
function ctxMenu(e, q) {
  if (ed.on) return menuAt(e, [['ok', 'Skizze beenden', () => exitSketch(true)], ['select', 'Auswählen', () => ed.setTool('select'), 'V'], ['line', 'Linie', () => ed.setTool('line'), 'L'], ['dim', 'Bemaßen', () => ed.setTool('dim'), 'D'], null, ['orient', 'Normal auf', lookAt, 'N'], ed.sel.size && ['no', 'Löschen', () => ed.del(), 'Entf']].filter(x => x !== 0));
  if (mode?.kind === 'feat') return menuAt(e, [['ok', 'Übernehmen', accept, '↵'], ['no', 'Abbrechen', () => cancel(), 'Esc']]);
  if (mode?.kind === 'mate') return; if (isAsm()) { const p = view.pick(q.x, q.y, k => k === 'face'); if (p) { const id = res.topo.faces[p.i].cid; selection = [{ k: 'comp', id }]; scene(); ui(); return compMenu(e, compOf(id)); } return menuAt(e, [['insert', 'Teil einfügen', insertDlg, 'I'], ['mate', 'Verknüpfung', () => startMate(), 'M'], ['fit', 'Einpassen', () => view.fit(), 'F']]); }
  const p = view.pick(q.x, q.y, want); if (p && !selection.some(s => same(s, p))) choose(p); if (mode) return; menuAt(e, [p?.k === 'face' && ['sketch', 'Skizze auf Fläche', startSketch], p?.k === 'face' && ['shell', 'Wandung', () => startFeat('shell')], p?.k === 'edge' && ['fillet', 'Verrundung', () => startFeat('fillet')], p?.k === 'edge' && ['chamfer', 'Fase', () => startFeat('chamfer')], p?.k === 'face' && ['orient', 'Normal auf', normalTo, 'N'], ['fit', 'Einpassen', () => view.fit(), 'F'], ['orient', 'Isometrisch', () => view.orient('iso'), '7']].filter(Boolean));
}
const TYPES = { PLANE: 'Ebene Fläche', CYLINDRE: 'Zylinderfläche', CONE: 'Kegelfläche', SPHERE: 'Kugelfläche', TORUS: 'Torusfläche', LINE: 'Gerade Kante', CIRCLE: 'Kreiskante' }, tn = r => TYPES[r.type] || (r.area ? 'Freiformfläche' : 'Kurve');
function info(s) { if (s.k === 'face') return `${tn(s.ref)}, ${fmt(s.ref.area, 2)} mm²`; if (s.k === 'edge') return `${tn(s.ref)}, Länge ${fmt(s.ref.len)} mm` + (s.ref.r ? `, Radius ${fmt(s.ref.r)} mm` : ''); if (s.k === 'std') return STD[s.v].name; if (s.k === 'comp') return compOf(s.id)?.name; const f = byId(s.id); return f && f.name; }
/* PropertyManager */
const label = (b, v) => typeof v === 'string' ? byId(v)?.name || '?' : v.k === 'std' ? STD[v.v]?.name || 'Achse ' + v.v : v.k === 'feat' ? byId(v.id)?.name || '?' : info({ k: v.k || (v.area ? 'face' : 'edge'), ref: v.ref || v });
const pmHead = (ic, t, ok, no) => h('div', { class: 'pmh', html: icon(ic, 22) }, h('b', {}, t), ok && h('button', { class: 'yes', title: 'Übernehmen (Enter)', html: icon('ok'), onclick: ok }), no && h('button', { class: 'nope', title: 'Abbrechen (Esc)', html: icon('no'), onclick: no }));
let lvT; const live = () => { clearTimeout(lvT); lvT = setTimeout(rebuild, 120); };
function numField(id, lab, v, set, o = {}) { const i = h('input', { id, value: o.expr ?? fmt(v ?? 0, 4).replace(/\./g, ''), autocomplete: 'off', 'data-live': '1', oninput: () => { const x = calc(i.value, env()); if (isFinite(x)) set(o.int ? Math.max(o.int, Math.round(x)) : x, isExpr(i.value) ? i.value.trim() : null); }, onkeydown: e => { if (e.key === 'Enter') { i.blur(); o.enter?.(); } if (e.key === 'Escape') { i.blur(); o.esc?.(); } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const x = calc(i.value, env()); if (isFinite(x)) { i.value = fmt((['ta', 'px', 'py', 'rot'].includes(o.k) ? x : Math.max(1, x)) + (e.key === 'ArrowUp' ? 1 : -1), 4).replace(/\./g, ''); i.oninput(); } } }, onfocus: () => i.select(), onblur: () => ui() }); return h('div', { class: 'fld' }, h('label', { for: id }, lab + (o.expr ? ` = ${fmt(v)}` : '')), i); }
const txtField = (id, lab, v, set, enter) => h('div', { class: 'fld' }, h('label', { for: id }, lab), h('input', { id, value: v ?? '', maxlength: 60, autocomplete: 'off', 'data-live': '1', oninput: e => set(e.target.value), onkeydown: e => { if (e.key === 'Enter') { e.target.blur(); enter?.(); } if (e.key === 'Escape') e.target.blur(); } }));
const chkField = (id, lab, v, set) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', id, checked: !!v, onchange: e => set(e.target.checked) }), lab);
const selField = (id, lab, opts, v, set) => h('div', { class: 'fld' }, h('label', { for: id }, lab), h('select', { id, onchange: e => set(e.target.value) }, ...Object.entries(opts).map(function opt([k, n]) { return typeof n === 'object' ? h('optgroup', { label: k }, ...Object.entries(n).map(opt)) : h('option', { value: k, selected: k === v }, n); })));
function holeSize(f) { const s = HOLES[f.size]; if (!s) return; f.d = f.kind === 'tap' ? s[4] : s[0]; f.d2 = f.kind === 'csk' ? s[3] : s[1]; f.h2 = s[2]; }
function featPanel() {
  const f = mode.f, out = [pmHead(fIcon(f), fName(f), accept, () => cancel())], S = h('div', { class: 'sec' });
  for (const p of F[f.type].fl) {
    if (p.show && !p.show(f)) continue; const id = 'pm_' + p.k, set = (v, x) => { f[p.k] = v; if (p.t === 'num') { const X = { ...f.x }; if (x) X[p.k] = x; else delete X[p.k]; if (Object.keys(X).length) f.x = X; else delete f.x; } if (p.hole) holeSize(f); if (p.thr && PITCH[f.size]) f.p = PITCH[f.size]; if (p.free) f.size = 'frei'; if (p.k === 'end' || p.k === 'body') box = picksIn().find(q => !f[q.k] || !f[q.k].length && Array.isArray(f[q.k])) || box; live(); if (p.t === 'sel' || p.t === 'chk') { scene(); ui(); } };
    if (p.t === 'num') S.append(numField(id, p.label, f[p.k], set, { ...p, expr: f.x?.[p.k], enter: accept, esc: () => cancel() })); else if (p.t === 'txt') S.append(txtField(id, p.label, f[p.k], set, accept)); else if (p.t === 'chk') S.append(chkField(id, p.label, f[p.k], set)); else if (p.t === 'sel') S.append(selField(id, p.label, p.opts(f), f[p.k], set));
    else {
      const v = [].concat(f[p.k] ?? []), sk = p.acc[0] === 'sketch', cand = sk ? doc.features.slice(0, upto()).filter(x => x.type === 'sketch' && !v.includes(x.id)) : p.acc[0] === 'feat' ? doc.features.filter(x => res.toolIds?.includes(x.id) && !v.includes(x.id)) : [];
      S.append(h('div', { class: 'fld' }, h('span', { class: 'lab' }, p.label), h('div', { class: 'box' + (box === p ? ' act' : ''), id, onclick: () => { box = p; scene(); ui(); } }, ...(v.length ? v.map((x, i) => h('div', {}, h('span', {}, label(p, x)), h('button', { title: 'Entfernen', html: icon('no', 11), onclick: e => { e.stopPropagation(); if (p.one) f[p.k] = null; else f[p.k].splice(i, 1); box = p; rebuild(); ui(); } }))) : [h('p', {}, { edge: 'Kanten im Modell anklicken', face: 'Flächen im Modell anklicken', plane: 'Ebene oder Fläche anklicken', axis: 'Kante anklicken oder Achse wählen', sketch: 'Skizze wählen', feat: 'Features wählen' }[p.acc[0]])]))));
      const qk = p.acc[0] === 'axis' ? ['X', 'Y', 'Z'].map(a => ['Achse ' + a, () => { f[p.k] = { k: 'std', v: a }; }]) : p.acc[0] === 'plane' ? [...Object.entries(STD).map(([v, s]) => [s.name.replace('Ebene ', ''), () => { f[p.k] = { k: 'std', v }; }]), ...doc.features.slice(0, upto()).filter(x => x.type === 'plane').map(x => [x.name, () => { f[p.k] = { k: 'feat', id: x.id }; }])] : box === p ? cand.map(x => [x.name, () => { if (p.one) f[p.k] = x.id; else (f[p.k] ||= []).push(x.id); }]) : [];
      if (qk.length) S.append(h('div', { class: 'quick' }, ...qk.map(([n, fn]) => h('button', { onclick: () => { box = p; fn(); box = picksIn().find(q => !f[q.k] || Array.isArray(f[q.k]) && !f[q.k].length) || p; rebuild(); scene(); ui(); } }, n))));
    }
  }
  out.push(S, h('div', { class: 'sec err', id: 'pmerr' }, mode.err || '')); return out;
}
function skPanel() {
  const s = ed.sk, out = [pmHead('sketch', byId(mode.id).name, () => exitSketch(true), () => exitSketch(false))], n = ed.sel.size;
  if (ed.tool === 'poly') out.push(h('div', { class: 'sec' }, numField('sk_n', 'Seitenzahl', ed.opt.sides, v => { ed.opt.sides = Math.min(60, v); }, { int: 3 }))); if (ed.tool === 'offset') out.push(h('div', { class: 'sec' }, numField('sk_o', 'Abstand (mm)', ed.opt.offset, v => { if (v > 0) ed.opt.offset = v; }), chkField('sk_i', 'Nach innen / andere Seite', ed.opt.inward, v => { ed.opt.inward = v; }))); if (ed.tool === 'sfillet') out.push(h('div', { class: 'sec' }, numField('sk_r', 'Radius (mm)', ed.opt.radius, v => { if (v > 0) ed.opt.radius = v; })));
  const dims = s.cons.filter(c => 'v' in c && (!n || ed.sel.has(c.id) || [...(c.p || []), ...(c.e || [])].some(i => ed.sel.has(i)))), rel = ed.relations();
  if (rel.length) out.push(h('div', { class: 'sec' }, h('h3', {}, 'Beziehung hinzufügen'), h('div', { class: 'quick' }, ...rel.map(t => h('button', { onclick: () => ed.relate(t) }, { pol: 'Auf Linie', poc: 'Auf Kreis' }[t] || RELN[t])))));
  if (n) out.push(h('div', { class: 'sec' }, h('h3', {}, `${n} ausgewählt`), h('div', { class: 'quick' }, h('button', { onclick: () => ed.toggleConstr() }, 'Konstruktion umschalten'), h('button', { onclick: () => ed.del() }, 'Löschen'))));
  if (dims.length) out.push(h('div', { class: 'sec' }, h('h3', {}, 'Maße'), ...dims.map(c => h('div', { class: 'li' }, h('span', {}, `${RELN[c.t]}: ${c.x ? c.x + ' = ' : ''}${fmt(c.v)}${c.t === 'ang' ? '°' : ''}`), h('button', { title: 'Ändern', html: icon('dim', 16), onclick: () => ed.editDim(c) }), h('button', { title: 'Löschen', html: icon('no', 11), onclick: () => ed.dropCon(c.id) })))));
  const cs = ed.consOf(); if (cs.length) out.push(h('div', { class: 'sec' }, h('h3', {}, 'Beziehungen'), ...cs.map(c => h('div', { class: 'li' }, h('span', {}, RELN[c.t]), h('button', { title: 'Löschen', html: icon('no', 11), onclick: () => ed.dropCon(c.id) })))));
  if (!Object.keys(s.ents).length) out.push(h('div', { class: 'empty' }, 'Oben ein Werkzeug wählen, zum Beispiel Rechteck Mitte, und am roten Ursprung beginnen.')); return out;
}
let mK = '', mD = null;
function measPanel() {
  const S = selection.filter(s => s.k === 'face' || s.k === 'edge'), out = [pmHead('measure', 'Messen', null, () => cancel())], rows = [], a = (x, y) => rows.push(h('dt', {}, x), h('dd', {}, y));
  S.forEach((s, i) => { const r = s.ref; a(`Element ${i + 1}`, tn(r)); if (r.area) a('Fläche', fmt(r.area) + ' mm²'); else a('Länge', fmt(r.len) + ' mm'); if (r.r) { a('Radius', fmt(r.r) + ' mm'); a('Durchmesser', fmt(2 * r.r) + ' mm'); } });
  if (S.length > 1) a('Summe', S.every(s => s.k === 'edge') ? fmt(S.reduce((t, s) => t + s.ref.len, 0)) + ' mm' : S.every(s => s.k === 'face') ? fmt(S.reduce((t, s) => t + s.ref.area, 0)) + ' mm²' : 'gemischt');
  if (S.length === 2) {
    const k = S.map(s => s.k + s.i).join() + hi; if (k !== mK) { mK = k; mD = null; kernel.call('measure', Object.fromEntries(['a', 'b'].map((q, j) => { const s = S[j], c = isAsm() && compOf(s.ref.cid); return [q, c ? { k: s.k, i: s.ref.loc.i, at: { pid: c.pid, ...res.place[c.id] } } : { k: s.k, i: s.i }]; }))).then(d => { if (mK === k) { mD = d; ui(); } }, () => {}); } a('Kleinster Abstand', mD == null ? '…' : fmt(mD) + ' mm');
    const d = S.map(s => s.ref.type === 'LINE' ? s.ref.d : s.ref.type === 'PLANE' ? s.ref.n : null); if (d[0] && d[1]) { let w = Math.acos(Math.min(1, Math.abs(d[0].reduce((t, x, i) => t + x * d[1][i], 0)))) * 180 / Math.PI; if (S[0].k !== S[1].k) w = 90 - w; a('Winkel', fmt(w, 2) + '°'); }
    if (S[0].ref.o && S[1].ref.o) a('Mittenabstand', fmt(Math.hypot(...S[0].ref.o.map((x, i) => x - S[1].ref.o[i]))) + ' mm');
  }
  out.push(h('div', { class: 'sec' }, rows.length ? h('dl', {}, ...rows) : h('div', { class: 'note' }, 'Noch nichts ausgewählt.'))); return out;
}
/* Schnittansicht */
function toggleClip() { if (mode?.panel) return; if (clip) { clip = null; } else { const b = res.props; if (!b) return; clip = { v: 'XY', off: (b.min[2] + b.max[2]) / 2, flip: false }; } applyClip(); }
function applyClip() { setHover(null); if (!clip) view.setClip(null); else { const n = STD[clip.v].f.n; view.setClip({ n: n.map(x => clip.flip ? -x : x), o: n.map(x => x * clip.off) }); } if (mode?.kind === 'feat') view.setPreview(res.preview); scene(); ui(); }
function clipPanel() { const b = res.props || { min: [0, 0, 0], max: [1, 1, 1] }, i = { XY: 2, XZ: 1, YZ: 0 }[clip.v], r = h('input', { type: 'range', id: 'clip_o', min: b.min[i], max: b.max[i], step: 'any', value: clip.off, 'aria-label': 'Position', oninput: e => { clip.off = +e.target.value; const n = STD[clip.v].f.n; view.setClip({ n: n.map(x => clip.flip ? -x : x), o: n.map(x => x * clip.off) }); lab.textContent = `Position ${fmt(clip.off, 1)} mm`; } }), lab = h('span', { class: 'lab' }, `Position ${fmt(clip.off, 1)} mm`); return h('div', { class: 'sec' }, h('h3', {}, 'Schnittansicht'), selField('clip_v', 'Ebene', { XY: 'Vorne', XZ: 'Oben', YZ: 'Rechts' }, clip.v, v => { clip.v = v; const k = { XY: 2, XZ: 1, YZ: 0 }[v]; clip.off = (b.min[k] + b.max[k]) / 2; applyClip(); }), h('div', { class: 'fld' }, lab, r), h('div', { class: 'quick' }, h('button', { onclick: () => { clip.flip = !clip.flip; applyClip(); } }, 'Seite wechseln'), h('button', { onclick: toggleClip }, 'Schließen'))); }

/* ---------- Baugruppe ---------- */
async function runAsm() {
  busy = true; again = false; const w = waiters; waiters = []; $('stmsg').textContent = 'Wird berechnet …';
  try {
    const d = doc, r = await kernel.call('asmParts', { parts: Object.fromEntries(Object.entries(d.parts).map(([k, p]) => [k, p.features])), have: Object.keys(parts) });
    Object.assign(parts, r); if (doc === d) { for (const k in d.parts) { parts[k].color = d.parts[k].color || MATS[d.parts[k].material][2]; parts[k].mat = d.parts[k].material; } if (mode?.kind !== 'mate') asmErr = solveAsm(d, parts); view.ghost = false; view.setPreview(null); refreshAsm(); }
    $('stmsg').textContent = 'Bereit';
  } catch (e) { $('stmsg').textContent = 'Fehler'; toast(e.message); }
  busy = false; w.forEach(f => f()); ui(); if (again) run();
}
function refreshAsm() { res = merge(doc, parts, pid => MATS[doc.parts[pid].material][1], expl); view.setModel(res); reselect(); scene(); }
const locOf = r => { const L = parts[compOf(r.c).pid].topo[r.k + 's'], i = L.findIndex(x => x.type === r.ref.type && Math.hypot(...x.c.map((q, j) => q - r.ref.c[j])) < 1e-3); return i; };
const selComps = () => isAsm() ? [...new Set(selection.map(s => s.k === 'comp' ? s.id : s.ref?.cid))].map(compOf).filter(Boolean) : [], placedComps = () => doc.comps.filter(c => !c.hidden).map(({ id, pid, t, q, name }) => ({ id, pid, t, q, name, color: parts[pid].color })), freeId = (p, L) => p + (Math.max(0, ...L.map(x => +x.id.slice(1) || 0)) + 1);
function dragComp(P) {
  const c = compOf(P.comp); if (!c) return; const back = clone(doc.comps), v = view.tgt.clone().set((P.q.x - P.sx) * view.mmpx, -(P.q.y - P.sy) * view.mmpx, 0).applyQuaternion(view.q).toArray(); c.t = P.t0.map((x, i) => x + v[i]); if (solveAsm(doc, parts, c.id)) doc.comps = back; refreshAsm();
}
let insertNext = false;
async function insertPart(d) {
  const js = JSON.stringify(d.features), pid = Object.keys(doc.parts).find(k => JSON.stringify(doc.parts[k].features) === js && doc.parts[k].name === d.name) || 'p' + (Math.max(0, ...Object.keys(doc.parts).map(k => +k.slice(1) || 0)) + 1); doc.parts[pid] ||= d; await rebuild(); if (!isAsm()) return;
  const P = parts[pid]; if (!P?.props) { if (!doc.comps.some(c => c.pid === pid)) delete doc.parts[pid]; return toast('Dieses Teil enthält keinen Körper.'); }
  addComp(pid); commit(); view.fit();
}
function addComp(pid, q = [0, 0, 0, 1]) { let i = 1; const n = doc.parts[pid].name; while (doc.comps.some(c => c.name === `${n}-${i}`)) i++; const first = !doc.comps.length, P = parts[pid].props, c = { id: freeId('k', doc.comps), pid, name: `${n}-${i}`, t: first ? [0, 0, 0] : [(res.props?.max[0] ?? 0) + 15 - P.min[0], 0, 0], q, ...(first && { fixed: true }) }; doc.comps.push(c); selection = [{ k: 'comp', id: c.id }]; res = merge(doc, parts, () => 1); return c; }
function copyComps() { const L = selComps(); L.forEach(c => addComp(c.pid, c.q.slice())); commit(); }
function delComps() { const mt = selection.filter(s => s.k === 'mate').map(s => s.id), ids = selComps().map(c => c.id); if (!mt.length && !ids.length) return; doc.comps = doc.comps.filter(c => !ids.includes(c.id)); doc.mates = doc.mates.filter(m => !mt.includes(m.id) && !ids.includes(m.a.c) && !ids.includes(m.b.c)); for (const k in doc.parts) if (!doc.comps.some(c => c.pid === k)) { delete doc.parts[k]; } selection = []; commit(); }
const rotItems = c => ['X', 'Y', 'Z'].map((n, i) => ['rot', `Um ${n} drehen`, () => { const a = [0, 0, 0, Math.SQRT1_2]; a[i] = Math.SQRT1_2; const P = parts[c.pid].props, m = P.min.map((x, k) => (x + P.max[k]) / 2), at = q => view.tgt.clone().set(...m).applyQuaternion(view.q.clone().set(...q)).toArray(), o = at(c.q); c.q = qnorm(qmul(a, c.q)); const p = at(c.q); c.t = c.t.map((x, k) => x + o[k] - p[k]); commit(); }]);
function editPart(pid) { if (mode) return; const p = { doc, hist, hi, pid }; parent = p; setDoc(clone(doc.parts[pid]), true); }
async function backToAsm() { if (mode) leave(); const d = doc, p = parent; parent = null; doc = p.doc; hist = p.hist; hi = p.hi; doc.parts[p.pid] = d; tab = 'asm'; selection = []; clip = null; view.clip = null; if (JSON.stringify(doc) === hist[hi]) await rebuild(); else { commit(); await rebuild(); } view.fit(); }
function compMenu(e, c) { menuAt(e, [['part', 'Teil bearbeiten', () => editPart(c.pid)], ['origin', c.fixed ? 'Lösen' : 'Fixieren', () => { if (c.fixed) delete c.fixed; else c.fixed = true; commit(); }], ['eye', c.hidden ? 'Einblenden' : 'Ausblenden', () => { if (c.hidden) delete c.hidden; else c.hidden = true; commit(); }], ['copy', 'Kopieren', copyComps], ['mate', 'Verknüpfen', () => startMate(), 'M'], ...(c.fixed ? [] : [null, ...rotItems(c)]), null, ['new', 'Umbenennen', () => rename(c)], ['material', 'Material des Teils', () => matDlg(doc.parts[c.pid])], ['no', 'Löschen', delComps, 'Entf']]); }
function asmTree() {
  const on = r => selection.some(s => same(s, r)), row = (ic, n, ref, o = {}) => h('div', { class: ['row', o.cls, ref && on(ref) && 'on'].filter(Boolean).join(' '), title: o.title, onclick: e => ref && choose(ref, e.ctrlKey || e.metaKey || e.shiftKey), ondblclick: o.dbl, oncontextmenu: e => { e.preventDefault(); if (ref && !on(ref)) choose(ref); o.menu?.(e); }, html: icon(ic, 18) }, h('span', {}, n), ...(o.extra || [])), out = [];
  if (clip) out.push(clipPanel()); if (expl) out.push(h('div', { class: 'sec' }, h('h3', {}, 'Explosionsansicht'), h('input', { type: 'range', id: 'ex_r', min: 0.05, max: 2, step: .05, value: expl, 'aria-label': 'Abstand', oninput: e => { expl = +e.target.value; refreshAsm(); } })));
  const dof = doc.comps.length && res.mesh ? dofAsm(doc, parts) : null;
  out.push(h('div', { class: 'tree' }, row('asm', doc.name, null, { cls: 'root', dbl: renameDoc }), ...doc.comps.map(c => { const bad = Object.values(parts[c.pid]?.errors || {}).length; return row('part', c.name, { k: 'comp', id: c.id }, { cls: [c.hidden && 'after', bad && 'bad'].filter(Boolean).join(' '), title: bad ? 'Das Teil enthält Fehler' : null, dbl: () => editPart(c.pid), menu: e => compMenu(e, c), extra: [c.fixed && h('small', {}, 'fixiert'), h('button', { class: 'eye' + (c.hidden ? '' : ' on'), title: 'Ein-/Ausblenden', html: icon('eye', 16), onclick: ev => { ev.stopPropagation(); if (c.hidden) delete c.hidden; else c.hidden = true; commit(); } })].filter(Boolean) }); }),
    ...(doc.mates.length ? [row('mate', 'Verknüpfungen', null, { cls: 'root' }), ...doc.mates.map(m => row('mate', mateName(m), { k: 'mate', id: m.id }, { cls: 'sub' + (m.off ? ' off' : ''), title: mateName(m), dbl: () => startMate(m), menu: e => menuAt(e, [['mate', 'Bearbeiten', () => startMate(m)], ['no', m.off ? 'Unterdrückung aufheben' : 'Unterdrücken', () => { if (m.off) delete m.off; else m.off = true; commit(); }], ['no', 'Löschen', delComps, 'Entf']]) }))] : [])));
  if (asmErr) out.push(h('div', { class: 'sec' }, h('h3', {}, 'Was ist falsch?'), h('div', { class: 'err' }, asmErr))); if (dof != null) out.push(h('div', { class: 'sec note' }, dof ? `${dof} Freiheitsgrad${dof > 1 ? 'e' : ''} offen. Lose Teile lassen sich mit der Maus ziehen.` : 'Alle Teile sind vollständig verknüpft.'));
  const s = selection.filter(x => x.k !== 'comp' && x.k !== 'mate').map(info).filter(Boolean); if (s.length) out.push(h('div', { class: 'sec' }, h('h3', {}, 'Auswahl'), ...s.slice(0, 4).map(x => h('div', { class: 'note' }, x)))); return out;
}
const mateName = m => `${MATES[m.t]}${m.t === 'dist' ? ' ' + fmt(m.v) : m.t === 'ang' ? ' ' + fmt(m.v) + '°' : m.t === 'gear' ? ` ${m.z?.join(':') || '1:' + fmt(1 / m.v)}` : ''}: ${compOf(m.a.c)?.name}, ${compOf(m.b.c)?.name}`;
function startMate(m) {
  if (!ready || mode || doc.comps.length < 2) return; expl = 0; const old = { comps: clone(doc.comps), mates: clone(doc.mates) }, picks = selection.filter(s => s.k === 'face' || s.k === 'edge'); refreshAsm(); selection = [];
  mode = { kind: 'mate', old, base: { comps: clone(doc.comps), mates: clone(doc.mates).filter(x => x.id !== m?.id) }, m: m ? clone(m) : { id: freeId('m', doc.mates), t: null, v: 10 }, err: null }; for (const p of picks.slice(0, 2)) matePick(p); scene(); ui();
}
function matePick(p) {
  const M = mode.m, r = refOf(parts, doc, res.topo[p.k + 's'][p.i], p.k); try { geom(parts[compOf(r.c).pid].topo, r); } catch (e) { return toast(e.message); }
  if (!M.a || (M.a.c === r.c)) M.a = r; else M.b = r; if (M.b && M.a.c === M.b.c) M.b = null; delete M.al; delete M.sg; if (M.a && M.b) { const al = mateTypes(); if (!al.includes(M.t)) M.t = al[0]; if (M.t === 'gear') gearZ(M, true); } trial();
}
const mateTypes = () => { const { a, b } = mode.m; return a && b ? allowed(geom(parts[compOf(a.c).pid].topo, a), geom(parts[compOf(b.c).pid].topo, b)) : []; };
function trial() { const o = mode, M = o.m; doc.comps = clone(o.base.comps); doc.mates = clone(o.base.mates); o.err = null; if (M.a && M.b && M.t) { doc.mates.push(M); try { o.err = tryMate(doc, parts, M); } catch (e) { o.err = e.message; } } refreshAsm(); ui(); }
/** Zahnrad-Feature eines Teils: Zähnezahl und Richtung von Zahn 0. */
const gearOf = r => { const f = doc.parts[compOf(r.c).pid].features.find(f => f.type === 'gear' && !f.off_ && f.plane?.k === 'std'); return f && { z: Math.round(f.z), x: STD[f.plane.v].f.x, centred: !f.px && !f.py }; };
function gearZ(M, fresh) { if (fresh || !M.z) M.z = [gearOf(M.a)?.z || 20, gearOf(M.b)?.z || 20]; M.v = M.z[0] / M.z[1]; }
function mateOk() { const o = mode; if (!o.m.a || !o.m.b) return toast('Zwei Flächen oder Kanten an verschiedenen Teilen wählen.'); if (o.err) return toast(o.err); if (o.m.t === 'gear') { const a = gearOf(o.m.a), b = gearOf(o.m.b); if (a?.centred && b?.centred && !o.m.in && a.z === o.m.z[0] && b.z === o.m.z[1]) try { meshTeeth(doc, parts, o.m, a, b); } catch { /* Ausrichtung ist nur Komfort */ } } mode = null; asmErr = null; commit(); }
function matePanel() {
  const M = mode.m, S = h('div', { class: 'sec' }), nm = r => r ? `${tn(r.ref)}, ${compOf(r.c).name}` : null; S.append(h('div', { class: 'fld' }, h('span', { class: 'lab' }, 'Zu verknüpfen'), h('div', { class: 'box act' }, ...[M.a, M.b].filter(Boolean).map((r, i) => h('div', {}, h('span', {}, nm(r)), h('button', { title: 'Entfernen', html: icon('no', 11), onclick: () => { if (r === M.a) { M.a = M.b; } M.b = null; if (!i && !M.a) delete M.a; delete M.al; delete M.sg; trial(); } }))), ...(M.a ? [] : [h('p', {}, 'Flächen oder Kanten anklicken')]))));
  const T = mateTypes(); if (T.length) S.append(h('div', { class: 'quick' }, ...T.map(t => h('button', { class: t === M.t ? 'on' : null, onclick: () => { if (t === 'ang' && M.t !== 'ang') M.v = 45; if (t === 'dist' && M.t !== 'dist') M.v = 10; M.t = t; if (t === 'gear') gearZ(M); else delete M.z; delete M.al; delete M.sg; trial(); } }, MATES[t]))));
  if (M.t === 'dist' || M.t === 'ang') S.append(numField('mt_v', M.t === 'dist' ? 'Abstand (mm)' : 'Winkel (°)', M.v, v => { M.v = v; clearTimeout(lvT); lvT = setTimeout(() => mode?.m === M && trial(), 150); }, { enter: () => { clearTimeout(lvT); trial(); mateOk(); }, esc: () => cancel() }));
  if (M.t === 'gear') { [0, 1].forEach(i => S.append(numField('mt_z' + i, `Zähne ${compOf([M.a, M.b][i].c).name}`, M.z[i], v => { M.z[i] = v; gearZ(M); }, { int: 1, enter: mateOk, esc: () => cancel() }))); S.append(chkField('mt_in', 'Innenverzahnung (gleicher Drehsinn)', M.in, v => { if (v) M.in = true; else delete M.in; }), h('div', { class: 'note' }, `Übersetzung 1:${fmt(1 / M.v)}. Der Achsabstand muss stimmen, die Zähne richtet MaxWorks beim Übernehmen aus.`)); return [pmHead('mate', 'Verknüpfung', mateOk, () => cancel()), S, h('div', { class: 'sec err', id: 'pmerr' }, mode.err || '')]; }
  if (T.length) S.append(h('div', { class: 'quick' }, h('button', { onclick: () => { M.al = -(M.al || 1); trial(); } }, 'Ausrichtung umkehren'), ...(M.t === 'dist' ? [h('button', { onclick: () => { M.sg = -(M.sg || 1); trial(); } }, 'Andere Seite')] : []))); return [pmHead('mate', 'Verknüpfung', mateOk, () => cancel()), S, h('div', { class: 'sec err', id: 'pmerr' }, mode.err || '')];
}
const bomRows = () => { const G = {}; for (const c of doc.comps) if (!c.hidden) { const g = G[c.pid] ||= { name: doc.parts[c.pid].name, n: 0, mat: MATS[doc.parts[c.pid].material][0], g: parts[c.pid].props.vol / 1000 * MATS[doc.parts[c.pid].material][1] }; g.n++; } return Object.values(G); };
function bomDlg() { const R = bomRows(), q = x => '"' + String(x).replace(/"/g, '""').replace(/^[=+\-@]/, "'$&") + '"', tr = (t, r) => h('tr', {}, ...r.map(x => h(t, {}, String(x)))); modal('Stückliste', h('table', {}, tr('th', ['Pos', 'Benennung', 'Menge', 'Werkstoff', 'Masse einzeln', 'Masse gesamt']), ...R.map((r, i) => tr('td', [i + 1, r.name, r.n, r.mat, gram(r.g), gram(r.g * r.n)]))), h('div', { class: 'acts' }, h('button', { class: 'btn pri', onclick: () => download(fileName() + ' Stückliste.csv', '\ufeff' + [['Pos', 'Benennung', 'Menge', 'Werkstoff', 'Masse einzeln (g)'], ...R.map((r, i) => [i + 1, r.name, r.n, r.mat, r.g.toFixed(2).replace('.', ',')])].map(r => r.map(q).join(';')).join('\r\n')) }, 'Als CSV speichern'))); }
async function clashDlg() { try { $('stmsg').textContent = 'Kollisionen werden geprüft …'; const L = await kernel.call('interference', { comps: placedComps() }); $('stmsg').textContent = 'Bereit'; modal('Kollisionsprüfung', ...(L.length ? L.map(x => h('div', { class: 'li' }, h('span', {}, `${compOf(x.a).name} und ${compOf(x.b).name}: ${fmt(x.vol, 2)} mm³`), h('button', { title: 'Zeigen', html: icon('eye', 16), onclick: () => { closeModal(); selection = [{ k: 'comp', id: x.a }, { k: 'comp', id: x.b }]; scene(); ui(); } }))) : [h('div', {}, 'Keine Überschneidungen gefunden.')])); } catch (e) { toast(e.message); } }
function insertDlg() { if (mode) return; modal('Teil einfügen', h('div', { class: 'cards' }, ...[['open', 'Aus Datei', () => { insertNext = true; $('fopen').click(); }], ['screw', 'Normteil', () => toolDlg(insertPart)], ['hole', 'Lagerbock', () => insertPart(SAMPLES.bock())], ['cpattern', 'Flansch', () => insertPart(SAMPLES.flansch())], ['shell', 'Gehäuse', () => insertPart(SAMPLES.gehaeuse())], ...Object.entries(doc.parts).map(([k, p]) => ['part', p.name, () => { addComp(k); commit(); view.fit(); }])].map(([i, n, f]) => h('button', { html: icon(i, 40), onclick: () => { closeModal(); f(); } }, n))), h('div', { class: 'note' }, 'Eigene Teile vorher mit Strg+S speichern und dann „Aus Datei“ wählen. STEP geht auch.')); }
let tbT = 'screw';
function toolDlg(cb) { const T = TOOLBOX[tbT], z = T.size && Object.keys(T.size)[Math.min(3, Object.keys(T.size).length - 1)]; modal('Normteile und Halbzeuge', selField('tb_t', 'Art', Object.fromEntries(Object.entries(TOOLBOX).map(([k, t]) => [k, t.n])), tbT, v => { tbT = v; toolDlg(cb); }), ...(T.size ? [selField('tb_z', 'Größe', T.size, z, () => {})] : []), ...T.num.map(([k, n, v]) => h('div', { class: 'fld' }, h('label', { for: 'tb_' + k }, n), h('input', { id: 'tb_' + k, value: fmt(v) }))), ...(T.chk || []).map(([k, n]) => chkField('tb_' + k, n, false, () => {})), h('div', { class: 'acts' }, h('button', { class: 'btn pri', onclick: () => { const v = {}; for (const [k, n] of T.num) { v[k] = calc($('tb_' + k).value); if (!(v[k] > 0)) return toast(n + ': Bitte eine Zahl größer als 0 eingeben.'); } for (const [k] of T.chk || []) v[k] = $('tb_' + k).checked; const d = T.make(T.size ? $('tb_z').value : '', v); closeModal(); cb(d); } }, 'Einfügen'))); }

/* ---------- Variablen und Konfigurationen ---------- */
function varDlg() {
  const rows = clone(doc.vars || []), tb = h('div', { class: 'vars' }), sync = () => { const e = {}; [...tb.querySelectorAll('.v')].forEach((r, i) => { const v = calc(rows[i].e, e), ok = NAME.test(rows[i].n); if (ok && isFinite(v)) e[rows[i].n] = v; r.querySelector('output').textContent = !ok ? 'Name ungültig' : isFinite(v) ? '= ' + fmt(v) : 'Fehler'; }); };
  const draw = () => { tb.replaceChildren(...rows.map((r, i) => h('div', { class: 'v' }, h('input', { value: r.n, 'aria-label': 'Name', placeholder: 'Name', oninput: e => { r.n = e.target.value.trim(); sync(); } }), h('input', { value: r.e, 'aria-label': 'Wert oder Formel', placeholder: 'Wert oder Formel', oninput: e => { r.e = e.target.value; sync(); } }), h('output', {}), h('button', { title: 'Löschen', html: icon('no', 12), onclick: () => { rows.splice(i, 1); draw(); } })))); sync(); };
  modal('Variablen', tb, h('div', { class: 'note' }, 'Danach in jedem Maß oder Zahlenfeld verwenden, zum Beispiel Breite/2 oder Höhe+5. Eine Variable darf auf weiter oben stehende zugreifen.'), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => { rows.push({ n: '', e: '' }); draw(); tb.lastElementChild.querySelector('input').focus(); } }, 'Variable hinzufügen'), h('button', { class: 'btn pri', onclick: () => { const L = rows.filter(r => r.n || r.e), e = {}; for (const r of L) { const v = calc(r.e, e); if (!NAME.test(r.n) || !isFinite(v)) return toast(`„${r.n || 'ohne Name'}“ ist ungültig.`); if (Object.hasOwn(e, r.n)) return toast(`„${r.n}“ gibt es doppelt.`); e[r.n] = v; } if (mode?.kind === 'feat') return toast('Zuerst das Feature abschließen.'); doc.vars = L; closeModal(); if (ed.on) ed.commit(); else commit(); } }, 'Übernehmen'))); if (!rows.length) rows.push({ n: 'Breite', e: '80' }); draw();
}
function cfgDlg() {
  if (mode) return toast('Zuerst den aktuellen Befehl abschließen.'); const L = doc.configs || [], done = () => { closeModal(); commit(); };
  modal('Konfigurationen', ...L.map((c, i) => h('div', { class: 'li' }, h('span', {}, c.n + (i === doc.cfg ? ' (aktiv)' : '')), i !== doc.cfg && h('button', { class: 'btn cf', onclick: () => { useCfg(doc, i); done(); } }, 'Aktivieren'), i !== doc.cfg && h('button', { title: 'Löschen', html: icon('no', 12), onclick: () => { L.splice(i, 1); if (doc.cfg > i) doc.cfg--; done(); } }))), h('div', { class: 'note' }, 'Jede Konfiguration merkt sich eigene Variablenwerte und unterdrückte Features. Neue Konfiguration anlegen, dann Variablen ändern oder Features unterdrücken.'), h('div', { class: 'fld' }, h('label', { for: 'cf_n' }, 'Name'), h('input', { id: 'cf_n', value: L.length ? 'Variante ' + (L.length + 1) : 'Variante 2', maxlength: 40 })), h('div', { class: 'acts' }, h('button', { class: 'btn pri', onclick: () => { const n = $('cf_n').value.trim(); if (!n) return; if (!doc.configs?.length) { doc.configs = [{ n: 'Standard', ...snapCfg(doc) }]; doc.cfg = 0; } doc.configs.push({ n, ...snapCfg(doc) }); useCfg(doc, doc.configs.length - 1); done(); } }, 'Neue Konfiguration')));
}

/* ---------- Dialoge ---------- */
let tT; function toast(t) { const e = $('toast'); e.textContent = t; e.className = 'on'; clearTimeout(tT); tT = setTimeout(() => { e.className = ''; }, 4200); }
function hideMenu() { $('menu').hidden = true; }
function menuAt(e, items) { e.stopPropagation?.(); const m = $('menu'), r = e.currentTarget?.closest?.('#hud button') ? e.currentTarget.getBoundingClientRect() : null; m.replaceChildren(...items.filter(x => x !== false && x !== undefined).map(i => i ? h('button', { html: icon(i[0], 18), onclick: () => { hideMenu(); i[2](); } }, i[1], ...(i[3] ? [h('kbd', {}, i[3])] : [])) : h('hr'))); m.hidden = false; const x = r ? r.left : e.clientX, y = r ? r.bottom + 4 : e.clientY; m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + 'px'; }
addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) hideMenu(); if (!e.target.closest('#ask')) $('ask').hidden = true; }, true);
let askF; function ask(x, y, lab, v, cb) { const f = $('ask'), r = cv.getBoundingClientRect(); f.hidden = false; f.firstElementChild.textContent = lab; $('askv').value = typeof v === 'number' ? fmt(v, 4).replace(/\./g, '') : v; $('askv').inputMode = 'text'; askF = cb; f.style.left = Math.max(4, Math.min(innerWidth - 200, r.left + x + 12)) + 'px'; f.style.top = Math.max(4, Math.min(innerHeight - 80, r.top + y + 12)) + 'px'; setTimeout(() => { $('askv').focus(); $('askv').select(); }); }
$('ask').lastElementChild.innerHTML = icon('ok', 18); $('ask').onsubmit = e => { e.preventDefault(); const t = $('askv').value; $('ask').hidden = true; if (askF.text) return askF(t); const v = calc(t, env()); isFinite(v) ? askF(v, isExpr(t) ? t.trim() : null) : toast('Bitte eine Zahl oder Formel eingeben, zum Beispiel 25, 50/2 oder eine Variable.'); }; $('askv').onkeydown = e => { if (e.key === 'Escape') $('ask').hidden = true; };
const askText = (lab, v, cb) => { cb.text = true; ask(view.w / 2 - 100, 60, lab, v, cb); }, renameDoc = () => askText('Name des Teils', doc.name, t => { if (t.trim()) { doc.name = t.trim().slice(0, 80); commit(); } }), rename = f => askText('Name des Features', f.name, t => { if (t.trim()) { f.name = t.trim().slice(0, 60); commit(); } });
$('docname').onclick = renameDoc; $('fopen').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); else insertNext = false; }; addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && ready) openFile(f); });
function modal(t, ...c) { $('modal').replaceChildren(h('div', { class: 'dlg', role: 'dialog', 'aria-label': t }, h('header', {}, h('h2', {}, t), h('button', { title: 'Schließen', html: icon('no', 16), onclick: closeModal })), h('div', {}, ...c))); $('modal').hidden = false; $('modal').querySelector('.dlg>div button,.dlg input,.dlg select')?.focus(); }
function closeModal() { $('modal').hidden = true; $('modal').replaceChildren(); } $('modal').onpointerdown = e => { if (e.target === $('modal')) closeModal(); };
function newDlg() { modal('Neues Teil', h('div', { class: 'cards' }, ...[['part', 'Leeres Teil', () => ({ v: 1, name: 'Teil1', material: 'stahl', features: [] })], ['hole', 'Beispiel Lagerbock', SAMPLES.bock], ['cpattern', 'Beispiel Flansch', SAMPLES.flansch], ['shell', 'Beispiel Gehäuse', SAMPLES.gehaeuse], ['asm', 'Leere Baugruppe', newAsm], ['asm', 'Beispiel Baugruppe', sampleAsm], ['gear', 'Beispiel Getriebe', sampleGear], ['motion', 'Beispiel Kurbeltrieb', sampleCrank], ['words', 'Per Text beschreiben', 0], ...(part() && doc.features.length && !parent ? [['insert', 'Baugruppe aus diesem Teil', () => { const a = newAsm(); a.name = doc.name + ' Baugruppe'; a.parts.p1 = clone(doc); a.comps.push({ id: 'k1', pid: 'p1', name: doc.name + '-1', t: [0, 0, 0], q: [0, 0, 0, 1], fixed: true }); return a; }]] : []), ['screw', 'Normteil', null]].map(([i, n, f]) => h('button', { html: icon(i, 40), onclick: () => { closeModal(); f ? setDoc(f()) : f === 0 ? tools.textDlg() : toolDlg(d => setDoc(d)); } }, n))), h('div', { class: 'note' }, 'Das aktuelle Dokument wird ersetzt. Vorher speichern, wenn du es behalten willst.')); }
const mass = () => { const g = isAsm() ? res.props.mass : res.props.vol / 1000 * MATS[doc.material][1]; return gram(g); }, gram = g => { return g >= 1000 ? fmt(g / 1000) + ' kg' : fmt(g, 2) + ' g'; };
function massDlg() { const p = res.props; modal('Masseeigenschaften', h('dl', {}, ...[...(isAsm() ? [['Komponenten', String(doc.comps.filter(c => !c.hidden).length)]] : [['Material', MATS[doc.material][0]], ['Dichte', fmt(MATS[doc.material][1]) + ' g/cm³']]), ['Masse', mass()], ['Volumen', fmt(p.vol, 2) + ' mm³'], ['Oberfläche', fmt(p.area, 2) + ' mm²'], ['Schwerpunkt', p.com.map(x => fmt(Math.abs(x) < 5e-4 ? 0 : x)).join(' / ') + ' mm'], ['Hüllmaße', p.max.map((x, i) => fmt(x - p.min[i], 2)).join(' × ') + ' mm'], ['Körper', String(p.solids)]].flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]))); }
function matDlg(D) {
  if (!D?.features) D = doc; const c = h('input', { type: 'color', id: 'm_c', value: D.color || MATS[D.material][2], oninput: () => show() }), info = h('div', { class: 'note', id: 'm_i' }), sw = h('div', { class: 'sw' }, ...[['Schwarz', '#26282b'], ['Weiß', '#f1f2f3'], ['Grau', '#8a9096'], ['Rot', '#c0392f'], ['Orange', '#e07b28'], ['Gelb', '#ecc52e'], ['Grün', '#3d9a50'], ['Blau', '#2f6fb5'], ['Lila', '#7c55a8']].map(([n, x]) => h('button', { title: n, 'aria-label': n, style: 'background:' + x, 'data-c': x, onclick: () => { c.value = x; show(); } })));
  const show = k => { k ??= $('m_m')?.value || D.material; info.textContent = `Dichte ${fmt(MATS[k][1])} g/cm³. ${printInfo(k)}`; for (const b of sw.children) b.classList.toggle('on', b.dataset.c === c.value); }; show(D.material);
  modal('Material', selField('m_m', 'Werkstoff', matGroups(), D.material, v => { c.value = MATS[v][2]; show(v); }), info, h('div', { class: 'fld' }, h('label', { for: 'm_c' }, 'Farbe'), sw, c), h('div', { class: 'acts' }, h('button', { class: 'btn pri', onclick: () => { D.material = $('m_m').value; if (c.value === MATS[D.material][2]) delete D.color; else D.color = c.value; closeModal(); commit(); } }, 'Übernehmen')));
}
function expDlg() {
  const bt = h('button', { class: 'btn pri', onclick: async () => { const fm = $('x_f').value, zup = $('x_z').checked; if (fm === '3mf') { const d = tools.make3MF(zup ? 'Y+' : 'Z+'); closeModal(); return download(fileName() + '.3mf', d); } const q = +$('x_q').value; bt.disabled = true; try { const d = await kernel.call('exportAs', { fmt: fm, zup, q, name: doc.name, ...(isAsm() && { comps: placedComps() }) }); closeModal(); await download(`${fileName()}.${fm}`, d); } catch (e) { toast(e.message); } bt.disabled = false; } }, 'Exportieren');
  modal('Exportieren', selField('x_f', 'Format', { step: 'STEP, für andere CAD-Programme und Fertigung', '3mf': '3MF, für den 3D-Druck mit Farben und Einheiten', stl: 'STL, für den 3D-Druck' }, 'step', v => { $('x_z').checked = v !== 'step'; }), selField('x_q', 'Netzfeinheit (nur STL)', { 2: 'Grob', 1: 'Normal', .3: 'Fein' }, '1', () => {}), chkField('x_z', 'Z-Achse nach oben drehen', false, () => {}), h('div', { class: 'acts' }, bt));
}
const tools = makeTools({
  h, $, view, kernel, toast, modal, closeModal, download, fileName, fmt, numField, chkField, selField, pmHead, MATS, PRINT, matGroups, printInfo, scene, ui, info, cancel, isAsm, rebuild, mass, insert: insertPart, comp: compOf, placed: placedComps, quiet: commitQuiet, bom: () => bomRows().map(r => [r.name, r.n, r.mat]),
  get doc() { return doc; }, get res() { return res; }, get parts() { return parts; }, get err() { return asmErr; }, get mode() { return mode; }, set mode(m) { mode = m; }, get selection() { return selection; }, set selection(s) { selection = s; },
  clearClip() { if (clip) { clip = null; view.setClip(null); } }, flat() { if (expl) { expl = 0; refreshAsm(); } }, refresh: () => refreshAsm(),
  async replace(d) { if (mode) leave(); const c = doc.v; doc = { ...d, v: c || 1 }; doc.features.forEach(f => f.sk && solve(f.sk)); selection = []; tab = 'feat'; commit(); await rebuild(); },
});
function help() { modal('Tastenkürzel und Maus', h('div', { class: 'keys' }, ...[['Mittlere Taste', 'Drehen'], ['Rechts ziehen', tools.G.on ? 'Befehlsring' : 'Drehen'], ['Links ins Leere ziehen', 'Drehen'], ['Strg + mittlere', 'Verschieben'], ['Mausrad', 'Zoomen zum Zeiger'], ['Strg + Klick', 'Mehrfachauswahl'], ['1 bis 7', 'Standardansichten'], ['F', 'Einpassen'], ['N', 'Normal auf'], ['S', 'Skizze starten'], ['E / C', 'Aufsatz / Schnitt'], ['R / B', 'Verrundung / Bohrung'], ['Strg+Z / Y', 'Rückgängig / Wiederholen'], ['Strg+S / O', 'Speichern / Öffnen'], ['L M', 'Linie, Mittellinie'], ['R Z', 'Rechteck, Rechteck Mitte'], ['C A', 'Kreis, Bogen'], ['G O P', 'Vieleck, Langloch, Punkt'], ['D', 'Bemaßen'], ['T U K', 'Trimmen, Ecke runden, Kante'], ['B W', 'Spline, Offset'], ['X', 'Konstruktion'], ['I / M', 'Baugruppe: Teil einfügen / Verknüpfen'], ['Teil ziehen', 'Baugruppe: bewegen'], ['V / Esc', 'Auswählen / Abbrechen'], ['Entf', 'Löschen']].map(([a, b]) => h('div', {}, h('b', {}, a), b))), h('div', { class: 'note' }, 'Ablauf: Skizze auf einer Ebene zeichnen, mit „Bemaßen“ voll definieren (schwarz), Skizze beenden, dann austragen. Doppelklick im Baum bearbeitet jedes Feature nachträglich. In jedes Zahlenfeld passen Formeln und eigene Variablen, zum Beispiel Breite/2.'), chkField('h_g', 'Befehlsring beim Ziehen mit rechts (Mausgesten)', tools.G.on, v => { tools.G.on = v; }), ...(tools.mouse3.ok ? [h('div', { class: 'quick' }, h('button', { onclick: () => tools.mouse3.connect() }, tools.mouse3.on ? '3D-Maus ist verbunden' : '3D-Maus verbinden (SpaceMouse)'))] : [])); }

/* ---------- Start ---------- */
let inst = null;
(async () => {
  try { const d = await window.claude?.use?.('desktop'); if (d?.install && await d.install.state() === 'available') { inst = () => d.install.request(); ui(); } } catch { /* nicht verfügbar */ }
})();
new MutationObserver(() => { if (doc) { view.setModel(res); scene(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { if (doc) { view.setModel(res); scene(); } });
(async () => {
  doc = SAMPLES.bock(); hist = [JSON.stringify(doc)]; hi = 0; paint();
  try {
    const saved = await loadSaved(); if (saved?.features) doc = saved; paint();
    await kernel.start(n => { const t = 22942327; $('bar').style.width = Math.min(100, n / t * 100) + '%'; $('loadtxt').textContent = n < t ? `Geometriekern wird geladen: ${fmt(n / 1e6, 1)} von ${fmt(t / 1e6, 1)} MB` : 'Geometriekern wird gestartet'; });
    ready = true; $('loadtxt').textContent = 'Modell wird aufgebaut'; await setDoc(doc); $('load').remove(); window.maxworksDesktop?.onOpen(d => openFile(new File([d.data], d.name)));
  } catch (e) { $('load').querySelector('b').textContent = 'Start fehlgeschlagen'; $('loadtxt').textContent = e.message; }
})();
window.__mw = { pickFace: i => choose({ k: 'face', i }, mode?.kind === 'measure'), get doc() { return doc; }, get res() { return res; }, get mode() { return mode; }, view, ed, kernel, tools };
