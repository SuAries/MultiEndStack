const { app, BrowserWindow, ipcMain, net, protocol, session } = require('electron');
const path = require('node:path');
const { mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const { stat } = require('node:fs/promises');
const { validateBackend, validateRequest } = require('./policy.cjs');
const { registerDesktopNative } = require('./desktop-native.cjs');

protocol.registerSchemesAsPrivileged([{ scheme: 'multiendstack', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.enableSandbox();
app.setName('multiendstack-electron-react-django');
const profile = path.join(app.getPath('appData'), 'multiendstack-electron-react-django');
mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
const backend = validateBackend(process.env.MULTIENDSTACK_BACKEND_URL || 'http://127.0.0.1:8088');
const configDir = path.join(path.resolve(__dirname, '..'), 'config');
const devUrl = process.env.MULTIENDSTACK_DESKTOP_DEV_URL;
if (devUrl && new URL(devUrl).origin !== 'http://127.0.0.1:1420') throw new Error('Only the local MultiEndStack development server is allowed');
const appOrigin = devUrl ? new URL(devUrl).origin : 'multiendstack://app';
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'self'";
let window;

function trusted(url) {
  const value = new URL(url);
  return devUrl ? value.origin === appOrigin : value.protocol === 'multiendstack:' && value.host === 'app';
}
async function createWindow() {
  window = new BrowserWindow({
    title: 'multiendstack-electron-react-django', width: 1320, height: 860, minWidth: 960, minHeight: 640,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (!trusted(url)) event.preventDefault(); });
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  await window.loadURL(devUrl || 'multiendstack://app/index.html');
}
app.whenReady().then(async () => {
  if (devUrl) session.defaultSession.webRequest.onHeadersReceived({ urls: ['http://127.0.0.1:1420/*'] }, (details, callback) => callback({ responseHeaders: {
    ...details.responseHeaders,
    'Content-Security-Policy': [csp.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'").replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:1420")],
    'X-Content-Type-Options': ['nosniff'],
  } }));
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  const root = path.resolve(__dirname, '../frontend/dist');
  protocol.handle('multiendstack', async request => {
    const url = new URL(request.url);
    if (url.host !== 'app' || !['GET', 'HEAD'].includes(request.method)) return new Response('Forbidden', { status: 403 });
    let target = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (target !== root && !target.startsWith(root + path.sep)) return new Response('Forbidden', { status: 403 });
    try { if (!(await stat(target)).isFile()) target = path.join(root, 'index.html'); }
    catch { target = path.join(root, 'index.html'); }
    const response = await net.fetch(pathToFileURL(target).href);
    const headers = new Headers(response.headers);
    headers.set('Content-Security-Policy', csp);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(response.body, { status: response.status, headers });
  });
  ipcMain.handle('multiendstack:diagnostics', (event) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || !trusted(event.senderFrame.url)) throw new Error('Untrusted diagnostics caller');
    return {
      appName: app.getName(),
      appVersion: app.getVersion(),
      platform: process.platform,
      backendUrl: backend.origin,
      userDataDir: app.getPath('userData'),
      configDir,
      desktopTarget: 'electron',
    };
  });
  ipcMain.handle('multiendstack:api', async (event, request) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || !trusted(event.senderFrame.url)) throw new Error('Untrusted API caller');
    const input = validateRequest(request);
    const response = await net.fetch(new URL(input.path, backend).href, {
      method: input.method, headers: input.headers, body: input.body ?? undefined,
      credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    if (Number(response.headers.get('content-length')) > 2_097_152) throw new Error('API response exceeds limit');
    const reader = response.body?.getReader();
    const chunks = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2_097_152) { await reader.cancel(); throw new Error('API response exceeds limit'); }
        chunks.push(Buffer.from(value));
      }
    }
    return { status: response.status, headers: { 'content-type': response.headers.get('content-type') || 'application/json' }, body: Buffer.concat(chunks).toString('utf8') };
  });
  await createWindow();
  registerDesktopNative({
    getWindow: () => window,
    userDataDir: app.getPath('userData'),
    configDir,
    iconPath: path.join(__dirname, 'icon.png'),
  });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) void createWindow(); });
}).catch(error => { console.error(error); app.exit(1); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
