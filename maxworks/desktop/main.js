// MaxWorks als Programm: Fenster, lokale Dateien über app://, Dateizuordnung .maxworks, 3D-Maus.
const { app, BrowserWindow, protocol, session, shell, ipcMain, Menu } = require('electron');
const path = require('node:path'), fs = require('node:fs/promises');
const ROOT = path.join(__dirname, 'web'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.setAppUserModelId('de.maxworks.cad');
let win = null, ready = false, queue = [];
const fileIn = argv => argv.slice(1).find(a => /\.maxworks(\.json)?$/i.test(a));
async function openPath(p) { if (!p) return; if (!ready) { queue = [p]; return; } try { const data = await fs.readFile(p); win.webContents.send('open', { name: path.basename(p), data }); } catch { /* Datei nicht lesbar */ } }
const ours = e => e.senderFrame?.url.startsWith('app://maxworks/');
ipcMain.on('ready', e => { if (!ours(e)) return; ready = true; queue.splice(0).forEach(openPath); });

function open() {
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 560, show: false, title: 'MaxWorks', icon: path.join(__dirname, 'icon.png'), backgroundColor: '#eceef0', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://maxworks/')) e.preventDefault(); });
  win.webContents.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) ready = false; });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  win.on('closed', () => { win = null; ready = false; });
  win.loadURL('app://maxworks/index.html');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } openPath(fileIn(argv)); });
  app.whenReady().then(() => {
    protocol.handle('app', async q => {
      const u = new URL(q.url), p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname))); if (u.host !== 'maxworks' || !p.startsWith(ROOT + path.sep)) return new Response(null, { status: 404 });
      try { return new Response(await fs.readFile(p), { headers: { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff' } }); } catch { return new Response(null, { status: 404 }); }
    });
    // Nur die 3D-Maus (3Dconnexion, ältere Logitech-Modelle) darf angesprochen werden, sonst keine Berechtigungen
    const S = session.defaultSession, mouse = d => d.vendorId === 0x256f || d.vendorId === 0x046d;
    S.setPermissionCheckHandler((_, p) => p === 'hid'); S.setPermissionRequestHandler((_, p, cb) => cb(false)); S.setDevicePermissionHandler(d => d.deviceType === 'hid' && mouse(d.device));
    S.on('select-hid-device', (e, d, cb) => { e.preventDefault(); cb(d.deviceList.find(mouse)?.deviceId ?? null); });
    Menu.setApplicationMenu(null); queue = [fileIn(process.argv)].filter(Boolean); open();
  });
  app.on('window-all-closed', () => app.quit());
}
