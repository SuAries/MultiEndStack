const { Tray, Menu, globalShortcut, app, ipcMain } = require('electron');
const path = require('node:path');
const fsp = require('node:fs/promises');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const gzip = promisify(zlib.gzip);

const NATIVE_FLAG = process.env.MULTIENDSTACK_FEATURE_DESKTOP_NATIVE === 'true';
const LOCAL_FIRST_FLAG = process.env.MULTIENDSTACK_FEATURE_DESKTOP_LOCAL_FIRST === 'true';
const MAX_LOG_PACK_BYTES = 5 * 1024 * 1024;

function safeUserPath(userDataDir, target) {
  if (typeof target !== 'string' || !target.trim()) return null;
  const root = path.resolve(userDataDir);
  const resolved = path.resolve(root, target);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) return null;
  return resolved;
}

async function appendLog(userDataDir, line) {
  const dir = path.join(userDataDir, 'logs');
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'app.log');
  await fsp.appendFile(file, `${new Date().toISOString()} ${line}\n`, 'utf8');
}

async function readDrafts(userDataDir) {
  const file = path.join(userDataDir, 'drafts.json');
  try {
    const raw = await fsp.readFile(file, 'utf8');
    const payload = JSON.parse(raw);
    return Array.isArray(payload.items) ? payload.items : [];
  } catch {
    return [];
  }
}

async function writeDrafts(userDataDir, items) {
  const file = path.join(userDataDir, 'drafts.json');
  await fsp.writeFile(file, JSON.stringify({ items }, null, 2), 'utf8');
}

function registerDesktopNative({ getWindow, userDataDir, configDir, iconPath, trusted }) {
  if (!NATIVE_FLAG && !LOCAL_FIRST_FLAG) return;
  const assertTrustedCaller = (event) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) throw new Error('Untrusted caller');
    if (typeof trusted === 'function' && !trusted(event.senderFrame.url)) throw new Error('Untrusted caller');
  };
  let tray;
  const toggleWindow = () => {
    const window = getWindow();
    if (!window) return;
    if (window.isVisible()) {
      window.hide();
    } else {
      window.show();
      window.focus();
    }
  };
  if (NATIVE_FLAG) {
    tray = new Tray(iconPath);
    tray.setToolTip(app.getName());
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '显示/隐藏窗口', click: toggleWindow },
        { type: 'separator' },
        { label: '退出', click: () => app.quit() },
      ]),
    );
    tray.on('click', toggleWindow);
    const shortcut = process.platform === 'darwin' ? 'Command+Shift+O' : 'Control+Shift+O';
    if (!globalShortcut.register(shortcut, toggleWindow)) {
      void appendLog(userDataDir, `globalShortcut register failed: ${shortcut}`);
    }
    app.on('will-quit', () => globalShortcut.unregisterAll());
  }

  ipcMain.handle('multiendstack:log-pack', async (event, input) => {
    if (!NATIVE_FLAG) throw new Error('Desktop native feature disabled');
    assertTrustedCaller(event);
    const destination =
      safeUserPath(userDataDir, input?.destinationPath) ||
      path.join(userDataDir, 'log-pack');
    await fsp.mkdir(destination, { recursive: true });
    const logsDir = path.join(userDataDir, 'logs');
    await fsp.mkdir(logsDir, { recursive: true });
    await appendLog(userDataDir, 'log-pack requested');
    const entries = await fsp.readdir(logsDir, { withFileTypes: true }).catch(() => []);
    const chunks = [];
    let totalBytes = 0;
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const file = path.join(logsDir, entry.name);
      const body = await fsp.readFile(file).catch(() => Buffer.alloc(0));
      if (totalBytes + body.length > MAX_LOG_PACK_BYTES) {
        const slice = body.subarray(0, Math.max(0, MAX_LOG_PACK_BYTES - totalBytes));
        chunks.push(`### ${entry.name}\n`, slice.toString('utf8'), '\n');
        break;
      }
      totalBytes += body.length;
      chunks.push(`### ${entry.name}\n`, body.toString('utf8'), '\n');
    }
    chunks.push(`### diagnostics\nbackend=${process.env.MULTIENDSTACK_BACKEND_URL || ''}\nconfigDir=${configDir}\n`);
    const archive = await gzip(Buffer.from(chunks.join(''), 'utf8'));
    const target = path.join(destination, `multiendstack-logs-${Date.now()}.log.gz`);
    await fsp.writeFile(target, archive);
    return { path: target, bytes: archive.length };
  });

  ipcMain.handle('multiendstack:drafts:list', async (event) => {
    if (!LOCAL_FIRST_FLAG) throw new Error('Desktop local-first feature disabled');
    assertTrustedCaller(event);
    return { items: await readDrafts(userDataDir) };
  });

  ipcMain.handle('multiendstack:drafts:save', async (event, input) => {
    if (!LOCAL_FIRST_FLAG) throw new Error('Desktop local-first feature disabled');
    assertTrustedCaller(event);
    const entity = typeof input?.entity === 'string' ? input.entity.trim() : '';
    const payloadJson = typeof input?.payloadJson === 'string' ? input.payloadJson : '';
    const id = typeof input?.id === 'string' && input.id.trim() ? input.id.trim() : `draft-${Date.now()}`;
    if (!entity || entity.length > 80 || payloadJson.length > 500_000) throw new Error('Invalid draft payload');
    const items = await readDrafts(userDataDir);
    const draft = {
      id,
      entity,
      payloadJson,
      updatedAt: new Date().toISOString(),
      syncStatus: typeof input?.syncStatus === 'string' ? input.syncStatus : 'local',
    };
    const next = items.filter((item) => item.id !== id);
    next.unshift(draft);
    await writeDrafts(userDataDir, next.slice(0, 200));
    return draft;
  });

  ipcMain.handle('multiendstack:drafts:delete', async (event, input) => {
    if (!LOCAL_FIRST_FLAG) throw new Error('Desktop local-first feature disabled');
    assertTrustedCaller(event);
    const id = typeof input?.id === 'string' ? input.id.trim() : '';
    if (!id) throw new Error('Invalid draft id');
    const items = (await readDrafts(userDataDir)).filter((item) => item.id !== id);
    await writeDrafts(userDataDir, items);
    return { ok: true };
  });

  return { toggleWindow };
}

module.exports = { registerDesktopNative };
