// Zeichnungsableitung: A3-Blatt, Projektionsmethode 1 (Europa), als SVG.
const SC = [20, 10, 5, 2, 1, .5, .2, .1, .05, .02, .01];
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), f = v => (Math.round(v * 100) / 100).toString().replace('.', ','), n = v => +v.toFixed(3);
export function sheet({ views, box: [a, b] }, { name, material, mass, date, circles = [], bom = null }) {
  const W = b[0] - a[0], H = b[1] - a[1], D = b[2] - a[2], M = SC.find(s => (W + D) * s < 215 && (H + D) * s < 165) || .005;
  const ext = v => { const p = [...v.vis, ...v.hid].flat(), x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  const gapX = (260 - (W + D) * M) / 3, gapY = (215 - (H + D) * M) / 3, x1 = 30 + gapX, y1 = 22 + gapY;
  const put = (v, x, y, m) => { const e = ext(v), P = l => 'M' + l.map(q => n(x + (q[0] - e[0]) * m) + ' ' + n(y + (e[3] - q[1]) * m)).join('L'), d = l => l.map(P).join(''); return `<path d="${d(v.hid)}" stroke-width=".25" stroke-dasharray="2.500 1"/><path d="${d(v.vis)}" stroke-width=".5"/>`; };
  const t = (x, y, s, z = 3.5, r = '') => `<text x="${n(x)}" y="${n(y)}" font-size="${z}" ${r} fill="#000" stroke="none">${esc(s)}</text>`;
  const ar = (x, y, d) => `<path d="M${n(x)} ${n(y)}l${d}z" fill="#000" stroke="none"/>`;
  const hd = (x, y, w, v, from) => `<path d="M${n(x)} ${n(from)}V${n(y + 2)}M${n(x + w)} ${n(from)}V${n(y + 2)}M${n(x)} ${n(y)}H${n(x + w)}" stroke-width=".25"/>${ar(x, y, '3 .5v-1')}${ar(x + w, y, '-3 .5v-1')}${t(x + w / 2, y - 1.2, f(v), 3.5, 'text-anchor="middle"')}`;
  const vd = (x, y, h, v, from) => `<path d="M${n(from)} ${n(y)}H${n(x - 2)}M${n(from)} ${n(y + h)}H${n(x - 2)}M${n(x)} ${n(y)}V${n(y + h)}" stroke-width=".25"/>${ar(x, y, '.5 3h-1')}${ar(x, y + h, '.5 -3h-1')}${t(x - 1.2, y + h / 2, f(v), 3.5, `text-anchor="middle" transform="rotate(-90 ${n(x - 1.2)} ${n(y + h / 2)})"`)}`;
  // Bohrungen: Mittelkreuz und Durchmesser je Ansicht
  const holes = (view, x, y, ax, u, v) => {
    const e = ext(view), G = {}; for (const c of circles) { if (Math.abs(c.n[ax]) < .999) continue; const p = [u(c.o), v(c.o)], k = c.r.toFixed(2), L = G[k] ||= []; if (!L.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < .01)) L.push(p); }
    return Object.entries(G).slice(0, 5).map(([k, L], i) => {
      const r = k * M, at = p => [x + (p[0] - e[0]) * M, y + (e[3] - p[1]) * M]; let s = L.map(p => { const [a, b] = at(p), z = r + 2; return `<path d="M${n(a - z)} ${n(b)}H${n(a + z)}M${n(a)} ${n(b - z)}V${n(b + z)}" stroke-width=".18" stroke-dasharray="4 1 .6 1"/>`; }).join('');
      const [a, b] = at([...L].sort((p, q) => q[0] + q[1] - p[0] - p[1])[0]), w = (-35 - i * 24) * Math.PI / 180, c = Math.cos(w), d = Math.sin(w), l = r + 7 + 4 * i, tx = a + l * c, ty = b + l * d;
      return s + `<path d="M${n(a + r * c)} ${n(b + r * d)}L${n(tx)} ${n(ty)}h13" stroke-width=".25"/>` + t(tx + .8, ty - 1, `${L.length > 1 ? L.length + '× ' : ''}Ø${f(2 * k)}`, 3.2);
    }).join('');
  };
  const x2 = x1 + W * M + gapX, y2 = y1 + H * M + gapY, ie = ext(views.iso), iw = ie[2] - ie[0], ih = ie[3] - ie[1], im = Math.min(95 / iw, 95 / ih);
  const table = () => { const L = bom.slice(0, 14), y0 = 247 - 6 * (L.length + 1), X = [230, 241, 335, 353], row = (r, i) => r.map((c, k) => t(X[k] + 1.5, y0 + 6 * i + 4.2, String(c).slice(0, k === 1 ? 42 : 26), 3)).join(''); return `<path d="M230 247V${y0}H410${[...L.keys()].map(i => `M230 ${y0 + 6 * (i + 1)}H410`).join('')}M241 ${y0}V247M335 ${y0}V247M353 ${y0}V247" stroke-width=".3"/>${row(['Pos', 'Benennung', 'Menge', 'Werkstoff'], 0)}${L.map((r, i) => row([i + 1, ...r], i + 1)).join('')}`; };
  const scale = M >= 1 ? `${M}:1` : `1:${Math.round(1 / M)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="420mm" height="297mm" font-family="Arial,sans-serif" fill="none" stroke="#000" stroke-linejoin="round" stroke-linecap="round">
<rect x="0" y="0" width="420" height="297" fill="#fff" stroke="none"/><rect x="20" y="10" width="390" height="277" stroke-width=".7"/>
${put(views.front, x1, y1, M)}${put(views.left, x2, y1, M)}${put(views.top, x1, y2, M)}${put(views.iso, 345 - iw * im / 2, 85 - ih * im / 2, im)}
${holes(views.front, x1, y1, 2, o => o[0], o => o[1])}${holes(views.left, x2, y1, 0, o => o[2], o => o[1])}${holes(views.top, x1, y2, 1, o => o[0], o => -o[2])}
${bom ? table() : ''}
${hd(x1, y1 - 9, W * M, W, y1 - 1)}${vd(x1 - 9, y1, H * M, H, x1 - 1)}${hd(x2, y1 - 9, D * M, D, y1 - 1)}
<path d="M230 247H410M230 247V287M230 267H410M320 247V287M365 267V287" stroke-width=".5"/>
${t(233, 251.5, 'Benennung', 2.5)}${t(233, 261, name.slice(0, 34), 6)}${t(323, 251.5, 'Werkstoff', 2.5)}${t(323, 260, material, 4.5)}${t(233, 271.5, 'Erstellt mit', 2.5)}${t(233, 280, 'MaxWorks', 5)}${t(323, 271.5, 'Maßstab', 2.5)}${t(323, 280, scale, 5)}${t(368, 271.5, 'Masse', 2.5)}${t(368, 280, mass, 4)}${t(280, 271.5, 'Datum', 2.5)}${t(280, 280, date, 4)}
${t(24, 283, 'Projektionsmethode 1, Maße in mm (Hüllmaße)', 2.8)}</svg>`;
}
