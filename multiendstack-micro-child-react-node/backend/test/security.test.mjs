import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

// Native HTTP regression: an anonymous CSRF token must never survive a successful login.
test('session rotation, CSRF rejection and logout invalidate native HTTP authentication', { timeout: 30000 }, async t => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'multiendstack-node-security-'));
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const child = spawn(process.execPath, ['src/main.mjs'], { cwd: root, env: { ...process.env, MULTIENDSTACK_DB_URL: '', MULTIENDSTACK_DB_FILE: path.join(temporary, 'test.sqlite'), MULTIENDSTACK_ADMIN_USERNAME: 'admin', MULTIENDSTACK_ADMIN_PASSWORD: 'Test-only-password-2026!', MULTIENDSTACK_BIND_ADDRESS: '127.0.0.1', MULTIENDSTACK_BACKEND_PORT: String(port), MULTIENDSTACK_COOKIE_SECURE: 'false', MULTIENDSTACK_COOKIE_NAME: 'native_test_session' }, stdio: 'ignore' });
  t.after(async () => { if (child.exitCode === null) { child.kill('SIGTERM'); await new Promise(resolve => child.once('exit', resolve)); } await rm(temporary, { force: true, recursive: true }); });
  const origin = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(origin + '/api/health')).ok) { ready = true; break; } } catch { /* Wait for native listener. */ } await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready);
  const preflight = await fetch(origin + '/api/auth/csrf');
  const anonymous = preflight.headers.getSetCookie()[0];
  assert.match(anonymous, /^native_test_session=/);
  assert.match(anonymous, /HttpOnly/);
  const csrf = (await preflight.json()).token;
  const login = await fetch(origin + '/api/auth/login', { method: 'POST', headers: { Cookie: anonymous.split(';')[0], 'X-CSRF-TOKEN': csrf, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'Test-only-password-2026!' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  assert.notEqual(cookie, anonymous.split(';')[0]);
  assert.equal((await fetch(origin + '/api/auth/logout', { method: 'POST', headers: { Cookie: cookie, 'X-CSRF-TOKEN': csrf } })).status, 403);
  const next = await fetch(origin + '/api/auth/csrf', { headers: { Cookie: cookie } });
  const rotated = (await next.json()).token;
  assert.notEqual(rotated, csrf);
  assert.equal((await fetch(origin + '/api/auth/logout', { method: 'POST', headers: { Cookie: cookie, 'X-CSRF-TOKEN': rotated } })).status, 204);
  assert.equal((await fetch(origin + '/api/auth/me', { headers: { Cookie: cookie } })).status, 401);
});
