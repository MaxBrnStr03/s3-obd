// node maxworks/test/ui.test.mjs <a|b|c> [screenshot-ordner]   (Playwright + Chromium nötig; Teile laufen unabhängig)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('..', import.meta.url), types = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm' }, part = process.argv[2] || 'a', shots = process.argv[3],
  csp = "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline' https:; connect-src 'self'";
const srv = createServer(async (q, r) => { const p = q.url.split('?')[0]; try { const b = await readFile(new URL('.' + (p === '/' ? '/index.html' : p), root)); r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'text/html', 'content-security-policy': csp }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const br = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await br.newPage({ viewport: { width: 1440, height: 860 }, acceptDownloads: true }), errs = [];
await pg.route(/googleapis|gstatic/, r => r.abort()); pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && !/ERR_FAILED|404/.test(m.text()) && errs.push(m.text()));
const shot = n => shots && pg.screenshot({ path: `${shots}/${n}.png` }), sleep = t => pg.waitForTimeout(t);
const idle = async () => { await sleep(150); await pg.waitForFunction(() => document.getElementById('stmsg').textContent === 'Bereit'); await sleep(450); };
const vol = () => pg.evaluate(() => __mw.res.props?.vol), rib = t => pg.click(`#ribbon button[title^="${t}"]`), tabs = t => pg.click(`#tabs >> text=${t}`);
const near = (a, b, e = .01) => assert.ok(Math.abs(a - b) < e, `${a} statt ${b}`);
const at = async (x, y) => { const p = await pg.evaluate(([x, y]) => { const q = __mw.ed.P([x, y]), r = document.getElementById('gl').getBoundingClientRect(); return [q[0] + r.left, q[1] + r.top]; }, [x, y]); return p; };
const clk = async (x, y, o) => { const p = await at(x, y); await pg.mouse.move(...p); await sleep(40); await pg.mouse.click(...p, o); await sleep(60); };
const p3 = async (...c) => pg.evaluate(c => { const q = __mw.view.project(c), r = document.getElementById('gl').getBoundingClientRect(); return [q[0] + r.left, q[1] + r.top]; }, c);
const clk3 = async (...c) => { const p = await p3(...c); await pg.mouse.move(...p); await sleep(60); await pg.mouse.click(...p); await sleep(100); };
const type = async v => { await pg.waitForSelector('#ask:not([hidden])'); await sleep(30); await pg.fill('#askv', v); await pg.keyboard.press('Enter'); await sleep(120); };
let n = 0; const t = async (name, f) => { try { await f(); n++; console.log('ok  ', name); } catch (e) { process.exitCode = 1; console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 4).join(' ')); await shot('fail-' + name.replace(/\W+/g, '_')); } };

await pg.goto(`http://localhost:${srv.address().port}/`); await pg.waitForSelector('#load', { state: 'detached', timeout: 90000 }); await idle();
const blank = async () => { await pg.click('#file button[title=Neu]'); await pg.click('text=Leeres Teil'); await idle(); }, pick = async e => { await pg.keyboard.press('s'); await pg.click(`.row:has-text("${e}")`); await idle(); }, tool = async l => { await tabs('Skizze'); await rib(l); }, feats = async l => { await tabs('Features'); await rib(l); await idle(); };
const loops = () => pg.evaluate(async () => { const { profile } = await import('./js/sketch.js'); try { return profile(__mw.ed.sk).length; } catch (e) { return e.message; } }), one = async () => await loops() === 1;
if (part === 'a') {
await t('Start mit Lagerbock', async () => { near(await vol(), 204294, 1); await shot('1-start'); });
await t('Leeres Teil', async () => { await pg.click('#file button[title=Neu]'); await pg.click('text=Leeres Teil'); await idle(); assert.equal(await vol(), undefined); });
await t('Skizze auf Ebene, Rechteck, Bemaßung', async () => {
  await rib('Skizze'); await pg.click('.row:has-text("Ebene oben")'); await idle(); await pg.keyboard.press('z'); await clk(0, 0); await clk(33, 21); assert.equal(await pg.evaluate(() => __mw.ed.info.dof), 2);
  await pg.keyboard.press('d'); await clk(10, -21); await clk(0, -30); await type('80'); await clk(40, 8); await clk(52, 5); await type('100/2'); assert.equal(await pg.textContent('#stdof'), 'Voll definiert');
});
await t('Kreis mit Durchmesser, Bilder', async () => { await pg.keyboard.press('c'); await clk(20, 10); await clk(27, 10); await pg.keyboard.press('d'); await clk(20 + 7 * Math.cos(1), 10 + 7 * Math.sin(1)); await clk(30, 32); await type('12'); await shot('2-skizze'); });
await t('Punkt ziehen ändert Position', async () => { await pg.keyboard.press('v'); const a = await at(20, 10), b = await at(-15, 5); await pg.mouse.move(...a); await pg.mouse.down(); await pg.mouse.move((a[0] + b[0]) / 2, a[1], { steps: 4 }); await pg.mouse.move(...b, { steps: 4 }); await sleep(60); await pg.mouse.up(); await idle(); const c = await pg.evaluate(() => { const s = __mw.ed.sk, e = Object.values(s.ents).find(e => e.t === 'circle'); return s.pts[e.o]; }); near(c[0], -15, .5); near(c[1], 5, .5); });
await t('Aufsatz mit Vorschau', async () => { await tabs('Features'); await rib('Aufsatz austragen'); await idle(); await pg.fill('#pm_depth', '25'); await idle(); await shot('3-aufsatz'); await pg.keyboard.press('Enter'); await idle(); near(await vol(), (4000 - Math.PI * 36) * 25); });
await t('Verrundung über Kantenwahl', async () => { await rib('Verrundung'); await idle(); await clk3(40, 12, 25); await idle(); assert.equal(await pg.evaluate(() => __mw.mode.f.edges.length), 1); await pg.fill('#pm_r', '6'); await idle(); await shot('4-verrundung'); await pg.click('.pmh .yes'); await idle(); near(await vol(), (4000 - Math.PI * 36 - (4 - Math.PI) * 9) * 25); });
await t('Skizze auf Fläche, Linienzug, Schnitt', async () => {
  await clk3(10, 25, -10); await pg.keyboard.press('s'); await idle(); await pg.keyboard.press('l'); for (const p of [[5, 5], [25, 5], [25, 17], [5, 5]]) await clk(...p); await pg.keyboard.press('Escape'); const v = await vol();
  assert.equal(await pg.evaluate(() => Object.keys(__mw.ed.sk.ents).length), 3); await tabs('Features'); await rib('Schnitt austragen'); await idle(); await pg.fill('#pm_depth', '10'); await idle(); await pg.keyboard.press('Enter'); await idle(); near(v - await vol(), 1200, 20);
});
await t('Tiefe später ändern: Baum folgt', async () => { const v = await vol(); await pg.dblclick('.row:has-text("Aufsatz1")'); await idle(); await pg.fill('#pm_depth', '40'); await idle(); await pg.keyboard.press('Enter'); await idle(); near(await vol() - v, (4000 - Math.PI * 36 - (4 - Math.PI) * 9) * 15); assert.deepEqual(await pg.evaluate(() => __mw.res.errors), {}); });
await t('Rückgängig und Wiederholen', async () => { const v = await vol(); await pg.keyboard.press('Control+z'); await idle(); assert.ok(await vol() < v); await pg.keyboard.press('Control+y'); await idle(); near(await vol(), v); });
await t('Unterdrücken und Löschen', async () => { const v = await vol(); await pg.click('.row:has-text("Verrundung1")', { button: 'right' }); await pg.click('#menu >> text=Unterdrücken'); await idle(); near(await vol() - v, (4 - Math.PI) * 9 * 40); await pg.click('.row:has-text("Verrundung1")'); await pg.keyboard.press('Delete'); await idle(); assert.equal(await pg.locator('.row:has-text("Verrundung1")').count(), 0); });
await t('Messen, Masse, Schnittansicht', async () => {
  await tabs('Auswerten'); await rib('Messen'); await clk3(40, 20, 25); await sleep(200); assert.match(await pg.textContent('#panel'), /Länge40 mm/); await pg.keyboard.press('Escape'); await idle(); await rib('Masseeigenschaften'); assert.match(await pg.textContent('.dlg'), /80 × 40 × 50/); await pg.keyboard.press('Escape'); await rib('Schnittansicht'); await sleep(300); await shot('5-schnitt'); await rib('Schnittansicht');
});
await t('Zeichnung und Export', async () => { await rib('Zeichnung ableiten'); await pg.waitForSelector('.sheet svg'); await shot('6-zeichnung'); await pg.keyboard.press('Escape'); await rib('Exportieren'); const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('.dlg .btn.pri')]); assert.match(await readFile(await d.path(), 'utf8'), /^ISO-10303-21/); });
await t('Automatisch gespeichert nach Neuladen', async () => { const v = await vol(); await sleep(500); await pg.reload(); await pg.waitForSelector('#load', { state: 'detached', timeout: 90000 }); await idle(); near(await vol(), v); });
}
if (part === 'b') {
await t('Beispiele laden, dunkles Design', async () => { for (const [k, v] of [['Flansch', 190002], ['Gehäuse', 38178], ['Lagerbock', 204294]]) { await pg.click('#file button[title=Neu]'); await pg.click(`.dlg >> text=Beispiel ${k}`); await idle(); near(await vol(), v, 1); } await pg.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await tabs('Features'); await pg.dblclick('.row:has-text("Skizze2")'); await idle(); await shot('7-dunkel'); await pg.keyboard.press('Escape'); });
}
if (part === 'c') {
await t('Rotation mit Mittellinie', async () => {
  await blank(); await pick('Ebene vorne'); await pg.keyboard.press('m'); await clk(0, 0); await clk(0, 30); await pg.keyboard.press('r'); await clk(10, 0); await clk(25, 12); await feats('Aufsatz rotieren'); await pg.keyboard.press('Enter'); await idle(); const v = await vol(); assert.ok(Math.abs(v - Math.PI * (625 - 100) * 12) < 900, v);
});
await t('Bohrungsassistent und Kreismuster per Oberfläche', async () => {
  await clk3(17, 12, 0); await pg.keyboard.press('s'); await idle(); await pg.keyboard.press('p'); await clk(17.5, 0); await feats('Bohrungsassistent'); await pg.selectOption('#pm_size', 'M3'); await idle(); const v = await vol(); await pg.click('.pmh .yes'); await idle(); const hole = v - await vol(); assert.ok(Math.abs(hole - Math.PI * 1.7 ** 2 * 12) < 3, hole);
  await rib('Kreismuster'); await idle(); await pg.click('.quick >> text=Bohrung1'); await idle(); await pg.click('.pmh .yes'); await idle(); near(v - await vol(), 6 * hole, .5);
});
await t('Langloch, Vieleck, Bogen, Trimmen, Ecke runden', async () => {
  await blank(); await pick('Ebene vorne'); await pg.keyboard.press('o'); await clk(-30, 20); await clk(0, 20); await clk(0, 28); assert.ok(await one()); await pg.keyboard.press('g'); await clk(-30, -15); await clk(-20, -15); assert.equal(await loops(), 2);
  await tool('Bogen 3 Punkte'); await clk(20, -20); await clk(40, -20); await clk(30, -10); await pg.keyboard.press('l'); await clk(20, -20); await clk(40, -20); await pg.keyboard.press('Escape'); assert.equal(await loops(), 3);
  await pg.keyboard.press('r'); await clk(20, 5); await clk(45, 30); await pg.keyboard.press('u'); await clk(45, 30); assert.equal(await loops(), 4);
  await tool('Linie'); await clk(10, 15); await clk(52, 15); await pg.keyboard.press('Escape'); await pg.keyboard.press('t'); await clk(14, 15); await clk(49, 15); await clk(20, 10); await clk(32, 5); await clk(45, 10); await shot('8-werkzeuge'); assert.equal(await loops(), 4);
  await feats('Aufsatz austragen'); await pg.keyboard.press('Enter'); await idle(); assert.equal(await pg.evaluate(() => __mw.res.props.solids), 4);
});
await t('Beziehungen und Spiegeln in der Skizze', async () => {
  await blank(); await pick('Ebene rechts'); await pg.keyboard.press('m'); await clk(0, -20); await clk(0, 25); await pg.keyboard.press('Escape'); await pg.keyboard.press('l'); await clk(10, 0); await clk(30, 8); await clk(12, 20); await clk(10, 0); await pg.keyboard.press('Escape'); await pg.keyboard.press('v');
  await clk(20, 4); await pg.click('.quick >> text=Horizontal'); const y = await pg.evaluate(() => { const s = __mw.ed.sk, e = Object.values(s.ents).filter(e => !e.c)[0]; return s.pts[e.a][1] - s.pts[e.b][1]; }); near(y, 0, 1e-6);
  await pg.evaluate(() => { __mw.ed.sel = new Set(Object.keys(__mw.ed.sk.ents)); }); await rib('Elemente spiegeln'); assert.equal(await loops(), 2);
});
await t('Körper: Wandung, Spiegeln, Ebene, Kante übernehmen, Rechtsklick', async () => {
  await blank(); await pick('Ebene oben'); await pg.keyboard.press('z'); await clk(0, 0); await clk(30, 20); await feats('Aufsatz austragen'); await pg.keyboard.press('Enter'); await idle(); const v = await vol(); await clk3(5, 20, 5); await rib('Wandung'); await idle(); await pg.keyboard.press('Enter'); await idle(); assert.ok(await vol() < v / 2);
  await rib('Referenzebene'); await idle(); await pg.click('.quick >> text=oben'); await idle(); await pg.fill('#pm_off', '35'); await idle(); await shot('9-ebene'); await pg.keyboard.press('Enter'); await idle(); await pg.click('.row:has-text("Ebene1")', { button: 'right' }); await pg.click('#menu >> text=Skizze auf Ebene'); await idle(); await pg.keyboard.press('k'); for (const p of [[0, 20], [0, -20], [30, 3], [-30, 3]]) await clk(...p); assert.equal(await loops(), 1);
  await feats('Aufsatz austragen'); await idle(); await pg.keyboard.press('Escape'); await idle(); near(await pg.evaluate(() => Object.keys(__mw.res.errors).length), 0); const p = await p3(-10, 5, 20); await pg.mouse.click(...p, { button: 'right' }); assert.match(await pg.textContent('#menu'), /Skizze auf Fläche/); await pg.keyboard.press('Escape');
});
await t('Zurücksetzen, Skizze verwerfen, Speichern und Öffnen', async () => {
  const v = await vol(); await pg.click('.row:has-text("Aufsatz1")', { button: 'right' }); await pg.click('#menu >> text=Bis hier zurücksetzen'); await idle(); assert.ok(await vol() > v); await pg.click('.row:has-text("Aufsatz1")', { button: 'right' }); await pg.click('#menu >> text=Ans Ende rollen'); await idle(); near(await vol(), v);
  await pg.dblclick('.row:has-text("Skizze1")'); await idle(); await pg.keyboard.press('c'); await clk(5, 5); await clk(9, 5); await pg.click('.pmh .nope'); await idle(); near(await vol(), v);
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.keyboard.press('Control+s')]), f = await d.path(); await blank(); await pg.keyboard.press('Escape'); await pg.setInputFiles('#fopen', { name: 'x.maxworks.json', mimeType: 'application/json', buffer: await readFile(f) }); await idle(); near(await vol(), v);
});
}
await t('Keine Skriptfehler', () => assert.deepEqual(errs, []));
console.log(n + ' bestanden'); await br.close(); srv.close();
