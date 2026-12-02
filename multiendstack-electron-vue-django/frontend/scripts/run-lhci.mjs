import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const lhciCli = path.join(path.dirname(require.resolve('@lhci/cli/package.json')), 'src/cli.js');
const externalUrl = process.env.MULTIENDSTACK_APP_URL?.trim();
const port = Number(process.env.LHCI_PREVIEW_PORT || 4173);
const baseUrl = (externalUrl || `http://127.0.0.1:${port}`).replace(/\/$/, '');
const adminUser = process.env.MULTIENDSTACK_ADMIN_USER || 'admin';
const adminPassword = process.env.MULTIENDSTACK_ADMIN_PASSWORD || '123456';

function runStep(cmd, args, label) {
  const result = spawnSync(cmd, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${label} exited with code ${result.status ?? 1}`);
  }
}

async function waitForUrl(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status < 500) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function obtainSessionCookie() {
  try {
    const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
    if (!csrfResponse.ok) return null;
    const csrfData = await csrfResponse.json();
    const csrfToken = typeof csrfData?.token === 'string' ? csrfData.token : '';
    const cookies = [];
    const csrfCookies =
      typeof csrfResponse.headers.getSetCookie === 'function'
        ? csrfResponse.headers.getSetCookie()
        : [];
    for (const raw of csrfCookies) {
      const pair = raw.split(';', 1)[0]?.trim();
      if (pair) cookies.push(pair);
    }

    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
        ...(cookies.length ? { cookie: cookies.join('; ') } : {}),
      },
      body: JSON.stringify({ username: adminUser, password: adminPassword }),
    });
    if (!loginResponse.ok) return null;
    const loginCookies =
      typeof loginResponse.headers.getSetCookie === 'function'
        ? loginResponse.headers.getSetCookie()
        : [];
    for (const raw of loginCookies) {
      const pair = raw.split(';', 1)[0]?.trim();
      if (pair) cookies.push(pair);
    }
    const merged = new Map();
    for (const entry of cookies) {
      const eq = entry.indexOf('=');
      if (eq > 0) merged.set(entry.slice(0, eq), entry.slice(eq + 1));
    }
    if (!merged.size) return null;
    return [...merged.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  } catch {
    return null;
  }
}

let previewProcess = null;
const tempDir = mkdtempSync(path.join(os.tmpdir(), 'multiendstack-lhci-'));

try {
  rmSync(path.resolve('.lighthouseci'), { recursive: true, force: true });

  if (!externalUrl) {
    if (process.env.LHCI_SKIP_BUILD !== '1') {
      runStep(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['build'], 'Production build');
    }
    const vitePkgDir = path.dirname(require.resolve('vite/package.json'));
    const viteBin = path.join(vitePkgDir, 'bin', 'vite.js');
    previewProcess = spawn(
      process.execPath,
      [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      { stdio: 'inherit' },
    );
    await waitForUrl(`${baseUrl}/login`);
  }

  const loginConfigPath = path.join(tempDir, 'login.json');
  writeFileSync(
    loginConfigPath,
    JSON.stringify(
      {
        ci: {
          collect: {
            url: [`${baseUrl}/login`],
            numberOfRuns: 1,
          },
          upload: {
            target: 'filesystem',
            outputDir: '.lighthouseci',
          },
        },
      },
      null,
      2,
    ),
  );
  runStep(process.execPath, [lhciCli, 'collect', `--config=${loginConfigPath}`], 'LHCI collect (/login)');

  const cookieHeader = await obtainSessionCookie();
  if (cookieHeader) {
    const authConfigPath = path.join(tempDir, 'auth.json');
    writeFileSync(
      authConfigPath,
      JSON.stringify(
        {
          ci: {
            collect: {
              url: [`${baseUrl}/dashboard`, `${baseUrl}/ai/chat`],
              additive: true,
              numberOfRuns: 1,
              settings: {
                extraHeaders: {
                  Cookie: cookieHeader,
                },
              },
            },
            upload: {
              target: 'filesystem',
              outputDir: '.lighthouseci',
            },
          },
        },
        null,
        2,
      ),
    );
    runStep(
      process.execPath,
      [lhciCli, 'collect', `--config=${authConfigPath}`],
      'LHCI collect (authenticated pages)',
    );
  } else {
    console.warn('[audit:lhci] Backend session unavailable; skipped authenticated /dashboard and /ai/chat collection.');
  }

  runStep(process.execPath, [lhciCli, 'assert'], 'LHCI assert');
} finally {
  if (previewProcess && !previewProcess.killed) {
    previewProcess.kill('SIGTERM');
  }
  rmSync(tempDir, { recursive: true, force: true });
}
