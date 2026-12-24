// Rechnen in Zahlenfeldern, globale Variablen und Konfigurationen.
import { setDims } from './sketch.js';
export const NAME = /^[A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*$/;
const D = Math.PI / 180, FN = { sqrt: Math.sqrt, wurzel: Math.sqrt, sin: x => Math.sin(x * D), cos: x => Math.cos(x * D), tan: x => Math.tan(x * D), abs: Math.abs, pi: null };
export function calc(t, env = {}) {
  const s = String(t).replace(/,/g, '.').replace(/(\d)\s*mm\b/g, '$1').replace(/\s|°/g, ''); let i = 0;
  const atom = () => {
    if (s[i] === '-') { i++; return -pow(); }
    if (s[i] === '(') { i++; const v = sum(); if (s[i++] !== ')') throw 0; return v; }
    const w = /^[A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*/.exec(s.slice(i));
    if (w) { i += w[0].length; if (Object.hasOwn(env, w[0])) return env[w[0]]; const f = w[0].toLowerCase(); if (f === 'pi') return Math.PI; if (!FN[f] || s[i] !== '(') throw 0; return FN[f](atom()); }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return +m[0];
  };
  const pow = () => { const v = atom(); if (s[i] === '^') { i++; return v ** pow(); } return v; };
  const mul = () => { let v = pow(); while (s[i] === '*' || s[i] === '/') v = s[i++] === '*' ? v * pow() : v / pow(); return v; };
  const sum = () => { let v = mul(); while (s[i] === '+' || s[i] === '-') v = s[i++] === '+' ? v + mul() : v - mul(); return v; };
  try { const v = sum(); return i === s.length && isFinite(v) ? v : NaN; } catch { return NaN; }
}
export const isExpr = t => /[A-Za-zÄÖÜäöüß_]/.test(String(t).replace(/(\d)\s*mm\b/g, '$1'));
export function envOf(doc) { const env = {}; for (const v of doc.vars || []) { const x = calc(v.e, env); if (isFinite(x)) env[v.n] = x; } return env; }
/** Alle Ausdrücke auswerten und in Maße/Features schreiben. Liefert Fehlertexte. */
export function applyVars(doc) {
  const env = envOf(doc), err = [];
  for (const v of doc.vars || []) if (!(v.n in env)) err.push(`Variable „${v.n}“ lässt sich nicht berechnen.`);
  for (const f of doc.features || []) {
    if (f.x) for (const k in f.x) { const v = calc(f.x[k], env); if (isFinite(v)) f[k] = ['n', 'n2'].includes(k) ? Math.max(1, Math.round(v)) : v; else err.push(`${f.name}: „${f.x[k]}“ ist ungültig.`); }
    if (f.sk) {
      const ch = []; for (const c of f.sk.cons) if (c.x) { const v = calc(c.x, env); if (!isFinite(v)) err.push(`${f.name}: „${c.x}“ ist ungültig.`); else if (Math.abs(v - c.v) > 1e-9) ch.push([c.id, v]); }
      if (ch.length && !setDims(f.sk, ch)) err.push(`${f.name}: Mit diesen Variablen lässt sich die Skizze nicht lösen.`);
    }
  }
  return err;
}
export const snapCfg = doc => ({ vars: Object.fromEntries((doc.vars || []).map(v => [v.n, v.e])), off: doc.features.filter(f => f.off_).map(f => f.id) });
export function useCfg(doc, i) {
  if (doc.cfg != null && doc.configs[doc.cfg]) Object.assign(doc.configs[doc.cfg], snapCfg(doc));
  const c = doc.configs[i]; doc.cfg = i;
  for (const v of doc.vars || []) if (Object.hasOwn(c.vars, v.n)) v.e = c.vars[v.n];
  for (const f of doc.features) if (c.off.includes(f.id)) f.off_ = true; else delete f.off_;
}
