import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const frontend = path.join(root, 'frontend');
const frontendRequire = createRequire(path.join(frontend, 'package.json'));
const vite = path.join(path.dirname(frontendRequire.resolve('vite/package.json')), 'bin/vite.js');
const target = 'electron';
const desktopPort = (() => {
  const raw = process.env.MULTIENDSTACK_DESKTOP_PORT || process.env.MULTIENDSTACK_FRONTEND_PORT || '1420';
  const port = Number(raw);
  return Number.isFinite(port) && port > 0 ? Math.floor(port) : 1420;
})();
const desktopDevUrl = process.env.MULTIENDSTACK_DESKTOP_DEV_URL || `http://127.0.0.1:${desktopPort}`;
const children = new Set();

function resolvePackageManager() {
  const presetPath = path.join(root, 'multiendstack.preset.json');
  if (existsSync(presetPath)) {
    try {
      const preset = JSON.parse(readFileSync(presetPath, 'utf8'));
      if (['pnpm', 'npm', 'yarn'].includes(preset.preferredPackageManager)) return preset.preferredPackageManager;
    } catch { /* fall back to package.json */ }
  }
  return (require(path.join(root, 'package.json')).packageManager || 'npm').split('@')[0];
}

function launch(command, args, options = {}) {
  const child = spawn(command, args, { cwd: root, stdio: 'inherit', ...options });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}
function completed(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`Desktop process exited (${signal || code})`)));
  });
}
function stop() { for (const child of children) child.kill('SIGTERM'); }
process.once('SIGINT', () => { stop(); process.exitCode = 130; });
process.once('SIGTERM', () => { stop(); process.exitCode = 143; });
async function ready(child) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (child.exitCode !== null) throw new Error('Desktop frontend failed to start');
    try { if ((await fetch(desktopDevUrl)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Desktop frontend was not ready after 20 seconds (${desktopDevUrl})`);
}
function native(mode) {
  if (target === 'electron') {
    if (mode === 'build') return launch(process.execPath, [path.join(path.dirname(require.resolve('electron-builder/package.json')), 'cli.js'), '--config', 'desktop/electron-builder.json', '--dir']);
    return launch(require('electron'), [path.join(root, 'desktop/main.cjs')], {
      env: {
        ...process.env,
        ...(mode === 'dev' ? { MULTIENDSTACK_DESKTOP_DEV_URL: desktopDevUrl } : {}),
      },
    });
  }
  const cli = path.join(path.dirname(require.resolve('@tauri-apps/cli/package.json')), 'tauri.js');
  const tauriArgs = mode === 'dev'
    ? ['dev', '--config', JSON.stringify({ build: { devUrl: desktopDevUrl } })]
    : ['build', ...(process.platform === 'darwin' ? ['--bundles', 'app'] : [])];
  return launch(process.execPath, [cli, ...tauriArgs], { cwd: path.join(root, 'desktop') });
}
try {
  const mode = process.argv[2] || 'dev';
  if (!['dev', 'build', 'start'].includes(mode)) throw new Error('Use desktop:dev, desktop:build, or desktop:start');
  if (mode === 'dev') {
    const server = launch(process.execPath, [vite, '--host', '127.0.0.1', '--port', String(desktopPort), '--strictPort'], {
      cwd: frontend,
      env: {
        ...process.env,
        MULTIENDSTACK_DESKTOP_PORT: String(desktopPort),
        MULTIENDSTACK_FRONTEND_PORT: String(desktopPort),
      },
    });
    await ready(server);
    await completed(native('dev'));
  } else if (mode === 'build') {
    const manager = resolvePackageManager();
    const buildArgs = manager === 'yarn' ? ['build'] : ['run', 'build'];
    await completed(launch(manager + (process.platform === 'win32' ? '.cmd' : ''), buildArgs, { cwd: frontend, shell: process.platform === 'win32' }));
    await completed(native('build'));
  } else if (target === 'electron') await completed(native('start'));
  else {
    const pkg = require(path.join(root, 'package.json'));
    await completed(launch(path.join(root, 'desktop/src-tauri/target/release', pkg.name + (process.platform === 'win32' ? '.exe' : '')), []));
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { stop(); }
