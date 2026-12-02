/** Native Node HTTP entry. */
import http from 'node:http';
import path from 'node:path';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ApiError, fail, invalid, now } from './errors.mjs';
import { database, loadState, saveState } from './db.mjs';
import { dispatch } from './routes.mjs';
import { info, error as logError } from './log.mjs';

const db = database();

// Serialize all SQLite transactions on the single connection so concurrent requests
// never throw "cannot start a transaction within a transaction".
let txChain = Promise.resolve();
function runInTx(work) {
  const next = txChain.then(work, work);
  txChain = next.then(() => undefined, () => undefined);
  return next;
}

async function commitAudit(actorUsername, action, target) {
  await runInTx(() => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const state = loadState(), baseline = structuredClone(state);
      state.audit.push({ actor: actorUsername || 'system', action, target: String(target), createdAt: now() });
      saveState(state, baseline);
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* Already rolled back. */ }
      throw error;
    }
  });
}

const staticDir = path.resolve(process.env.MULTIENDSTACK_STATIC_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'static'));
function serveStatic(req, res, pathname) {
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(404).end(); return; }
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { res.writeHead(400).end(); return; }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').includes('..') || decoded.startsWith('/api/') || decoded === '/api') { res.writeHead(404).end(); return; }
  let file = path.resolve(staticDir, `.${decoded}`);
  const within = candidate => candidate === staticDir || candidate.startsWith(staticDir + path.sep);
  try {
    if (!within(file)) throw new Error();
    if (!existsSync(file) || !statSync(file).isFile()) {
      if (path.extname(decoded) || decoded.startsWith('/assets/')) throw new Error();
      file = path.join(staticDir, 'index.html');
    }
    const actual = realpathSync(file), root = realpathSync(staticDir);
    if (!(actual === root || actual.startsWith(root + path.sep)) || !statSync(actual).isFile()) throw new Error();
    const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : readFileSync(actual));
  } catch { res.writeHead(404).end(); }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400).end(); return; }
  if (!url.pathname.startsWith('/api/') && url.pathname !== '/api') { serveStatic(req, res, url.pathname); return; }
  res.setHeader('Cache-Control', 'no-store');
  // Fast-path stateless health probe without loading/cloning SQLite state.
  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ status: 'UP' }));
    return;
  }
  let body = {};
  try {
    const chunks = []; let length = 0;
    for await (const chunk of req) { length += chunk.length; if (length > 1048576) fail(413, 'PAYLOAD_TOO_LARGE', '请求内容过大'); chunks.push(chunk); }
    if (length) { try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { invalid('请求 JSON 无效'); } if (!body || Array.isArray(body) || typeof body !== 'object') invalid(); }
    let answer = await runInTx(async () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const state = loadState(), baseline = structuredClone(state);
        let result;
        try { result = await dispatch(state, req, res, url, body); }
        catch (error) {
          const rollback = structuredClone(baseline);
          rollback.attempts = state.attempts; rollback.sessions = state.sessions;
          saveState(rollback, baseline); db.exec('COMMIT'); throw error;
        }
        saveState(state, baseline); db.exec('COMMIT');
        return result;
      } catch (error) { try { db.exec('ROLLBACK'); } catch { /* Already committed or rolled back. */ } throw error; }
    });
    // Outbound AI requests and SSE streaming execute AFTER the SQLite transaction commits.
    if (typeof answer?.deferred === 'function') {
      answer = await answer.deferred({ commitAudit });
    }
    if (typeof answer?.stream === 'function') {
      await answer.stream(res, { commitAudit });
      return;
    }
    res.writeHead(answer.status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(answer.value === undefined ? undefined : JSON.stringify(answer.value));
  } catch (error) {
    const known = error instanceof ApiError;
    if (!known) logError(error?.message || '未知异常', error);
    if (!res.headersSent) {
      res.writeHead(known ? error.status : 500, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ code: known ? error.code : 'INTERNAL', message: known ? error.message : '服务暂时不可用，请稍后重试' }));
    } else {
      res.end();
    }
  }
});
server.requestTimeout = 210000; server.headersTimeout = 65000;
const port = Number(process.env.MULTIENDSTACK_BACKEND_PORT || process.env.SERVER_PORT || 8088);
const host = process.env.MULTIENDSTACK_BIND_ADDRESS || '127.0.0.1';
server.listen(port, host, () => info(`服务已就绪 · http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/`));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
