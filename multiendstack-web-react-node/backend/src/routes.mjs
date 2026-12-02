/** HTTP route dispatch for /api. */
import { createHash } from 'node:crypto';
import { COOKIE_NAME, SESSION_TTL, PERMISSIONS, DEFAULT_SETTINGS, CODES } from './config.mjs';
import { fail, invalid, missing, forbidden, conflict, text, email, now } from './errors.mjs';
import { token, safeEqual, sessionHandle, passwordHash, matches, dummyHash } from './security.mjs';
import {
  validateUser, validateRole, validateMenu, actorFor, pcMenus, pcUserFields, grantMenuIds, pcRoleFields, pcMenuFields,
  normalizeAiBaseUrl, assertSafeAiUrl, publicAiProfile, aiProfilesView, validateAiProfileInput, validateAiProfileInputSafe, rolePermissions, optionalText, myNotifications,
} from './service.mjs';
import { dispatchAiStudio } from './ai_studio.mjs';
import {
  adminPlugins,
  adminWebhooks,
  adminMessageChannels,
  ssoProviders,
  copilotChat,
} from './stage_cd.mjs';
async function dispatch(state, req, res, url, body) {
  const p = url.pathname, method = req.method;
  const cookie = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE_NAME}=`));
  let sid = /^[a-f0-9]{64}$/.test(cookie?.slice(COOKIE_NAME.length + 1) ?? '') ? cookie.slice(COOKIE_NAME.length + 1) : '', session = state.sessions[sid];
  const setCookie = value => res.setHeader('Set-Cookie', `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax${process.env.MULTIENDSTACK_COOKIE_SECURE === 'true' ? '; Secure' : ''}${value ? '' : '; Max-Age=0'}`);
  const invalidate = () => { delete state.sessions[sid]; session = undefined; setCookie(''); };
  const timestamp = Date.now();
  for (const [id, s] of Object.entries(state.sessions)) if (s.expires <= timestamp) delete state.sessions[id];
  session = state.sessions[sid];
  let actor = session?.userId ? actorFor(state, session.userId) : null;
  if (session?.userId && (!actor || state.users.find(u => u.id === session.userId).authVersion !== session.authVersion)) { invalidate(); actor = null; }
  if (session) session.expires = timestamp + SESSION_TTL;
  const result = (status, value) => ({ status, value });
  const audit = (action, target) => state.audit.push({ actor: actor?.username || 'system', action, target: String(target), createdAt: now() });
  const grantPermissions = codes => { if (codes.some(c => !CODES.includes(c))) invalid('存在未知权限标识'); if (codes.some(c => !actor.permissions.includes(c))) forbidden(); };
  const grantRoles = codes => {
    for (const code of new Set(codes)) {
      const role = state.roles.find(r => r.code === code);
      if (!role) invalid('角色不存在');
      if (role.builtIn && !actor.roles.includes('admin')) forbidden();
      grantPermissions(rolePermissions(state, role));
      grantMenuIds(state,actor,role.menuIds || []);
    }
    return [...new Set(codes)];
  };
  if (method === 'GET' && p === '/api/health') return result(200, { status: 'UP' });
  if (method === 'GET' && p === '/api/auth/sso/providers') return result(200, ssoProviders());
  if (method === 'GET' && p === '/api/auth/csrf') {
    if (!session) { sid = token(); session = { csrf: token(), expires: timestamp + SESSION_TTL }; state.sessions[sid] = session; setCookie(sid); }
    return result(200, { token: session.csrf, headerName: 'X-CSRF-TOKEN' });
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && (!session || !safeEqual(req.headers['x-csrf-token'], session.csrf))) fail(403, 'FORBIDDEN', '没有权限，或页面凭据已过期，请刷新重试');
  if (method === 'POST' && p === '/api/auth/login') {
    if (!text(body.username, 64) || !text(body.password, 128)) invalid();
    const key = createHash('sha256').update(`${req.socket.remoteAddress}:${body.username}`.toLowerCase()).digest('hex');
    for (const [k, a] of Object.entries(state.attempts)) if (a.start <= timestamp - 600000) delete state.attempts[k];
    if (!state.attempts[key] && Object.keys(state.attempts).length >= 10000) fail(429, 'LOGIN_LIMIT', '登录请求繁忙，请稍后重试');
    const attempt = state.attempts[key] ||= { count: 0, start: timestamp };
    if (attempt.count >= 5) fail(429, 'LOGIN_LIMIT', '尝试次数过多，请十分钟后再试');
    attempt.count++;
    const user = state.users.find(u => u.username === body.username && u.enabled);
    const valid = matches(body.password, user?.password || dummyHash);
    if (!valid || !user) fail(401, 'INVALID_CREDENTIALS', '账号或密码不正确');
    delete state.attempts[key];
    delete state.sessions[sid]; sid = token();
    session = { userId: user.id, authVersion: user.authVersion, csrf: token(), expires: timestamp + SESSION_TTL };
    state.sessions[sid] = session; setCookie(sid); actor = actorFor(state, user.id);
    audit('auth:login', actor.username); return result(200, { user: actor });
  }
  if (!actor) fail(401, 'UNAUTHENTICATED', '请先登录或重新登录');
  const extended = pcDispatch(state,req,url,body,{actor,audit,grantRoles,invalidate});
  if (extended) return extended;
  const id = Number(actor.id);
  if (method === 'POST' && p === '/api/auth/logout') { audit('auth:logout', actor.username); invalidate(); return result(204); }
  if (method === 'GET' && p === '/api/auth/me') return result(200, { user: actor });
  if (method === 'GET' && p === '/api/me/menus') return result(200,pcMenus(state,actor));
  if (method === 'GET' && p === '/api/me/notifications') return result(200, myNotifications(actor));
  if (method === 'POST' && p === '/api/me/copilot/chat') {
    const answer = copilotChat(state, id, body);
    if (!answer) return missing();
    if (answer.error === 'validation') return invalid();
    return result(200, { reply: answer.reply, latencyMs: answer.latencyMs });
  }
  if (p === '/api/me/settings') {
    if (method === 'GET') return result(200, state.settings[id] || DEFAULT_SETTINGS);
    if (method === 'PUT') {
      if (!['light', 'dark'].includes(body.theme) || !/^#[0-9a-fA-F]{6}$/.test(body.accent) || !['vertical', 'horizontal'].includes(body.layout) || typeof body.tags !== 'boolean' || typeof body.dense !== 'boolean') invalid();
      state.settings[id] = { theme: body.theme, accent: body.accent, layout: body.layout, tags: body.tags, dense: body.dense }; return result(200, state.settings[id]);
    }
  }
  const requirePermission = (...codes) => { if (!codes.some(c => actor.permissions.includes(c))) forbidden(); };
  if (p === '/api/me/ai-profiles') {
    if (method === 'GET') { requirePermission('ai:read'); return result(200, aiProfilesView(state, id)); }
    if (method === 'POST') {
      requirePermission('ai:write');
      const input = await validateAiProfileInputSafe(body);
      const list = state.aiProfiles[id] || (state.aiProfiles[id] = []);
      const created = { id: state.next.aiProfiles++, ...input, updatedAt: now() };
      if (created.isDefault) for (const item of list) item.isDefault = false;
      list.push(created);
      if ((state.aiActive[id] == null) && created.enabled) state.aiActive[id] = created.id;
      audit('ai:create', created.id);
      return result(201, publicAiProfile(created));
    }
  }
  const resolveDraftAiCredentials = () => {
    const baseUrl = normalizeAiBaseUrl(typeof body.baseUrl === 'string' ? body.baseUrl : '');
    if (!baseUrl) invalid('Base URL 不能为空');
    let apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!apiKey && body.profileId != null) {
      if (!Number.isSafeInteger(body.profileId)) invalid();
      const profile = (state.aiProfiles[id] || []).find((item) => item.id === body.profileId);
      if (!profile) missing();
      apiKey = profile.apiKey?.trim() || '';
    }
    return { baseUrl, apiKey };
  };

  if (method === 'POST' && p === '/api/me/ai-profiles/test-connection') {
    requirePermission('ai:write');
    const { baseUrl, apiKey } = resolveDraftAiCredentials();
    if (!apiKey) return result(200, { ok: false, latencyMs: 0, message: '尚未填写 API Key' });
    return {
      status: 200,
      deferred: async () => {
        const started = Date.now();
        try {
          await assertSafeAiUrl(baseUrl);
          const response = await fetch(`${baseUrl}/models`, {
            headers: { Authorization: `Bearer ${apiKey}` },
            redirect: 'error',
            signal: AbortSignal.timeout(20000),
          });
          const latencyMs = Date.now() - started;
          if (response.ok) return result(200, { ok: true, latencyMs, message: '连接成功' });
          return result(200, { ok: false, latencyMs, message: `服务返回 HTTP ${response.status}` });
        } catch (error) {
          if (error?.status) return result(200, { ok: false, latencyMs: Date.now() - started, message: error.message });
          return result(200, { ok: false, latencyMs: Date.now() - started, message: `连接失败：${error.message}` });
        }
      },
    };
  }

  if (method === 'POST' && p === '/api/me/ai-profiles/probe-models') {
    requirePermission('ai:write');
    const { baseUrl, apiKey } = resolveDraftAiCredentials();
    if (!apiKey) invalid('请先填写 API Key（编辑已保存配置时可留空以使用已存密钥）');
    return {
      status: 200,
      deferred: async () => {
        try {
          await assertSafeAiUrl(baseUrl);
          const response = await fetch(`${baseUrl}/models`, {
            headers: { Authorization: `Bearer ${apiKey}` },
            redirect: 'error',
            signal: AbortSignal.timeout(20000),
          });
          if (!response.ok) invalid(`拉取模型失败：HTTP ${response.status}`);
          const payload = await response.json();
          const items = [];
          for (const entry of Array.isArray(payload?.data) ? payload.data : []) {
            const modelId = typeof entry?.id === 'string' ? entry.id.trim() : '';
            if (modelId && !items.includes(modelId)) items.push(modelId);
          }
          items.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
          return result(200, {
            items,
            message: items.length ? `已拉取 ${items.length} 个模型` : '服务未返回可用模型，请手动填写模型名',
          });
        } catch (error) {
          if (error?.status) throw error;
          invalid(`拉取模型失败：${error.message}`);
        }
      },
    };
  }
  const resolveAiChat = () => {
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 8000) invalid('请输入有效消息');
    const view = aiProfilesView(state, id);
    let profileId = body.profileId == null ? view.activeProfileId : body.profileId;
    if (profileId != null && !Number.isSafeInteger(profileId)) invalid();
    let profile = (state.aiProfiles[id] || []).find((item) => item.id === profileId);
    if (!profile) {
      profile =
        (state.aiProfiles[id] || []).find((item) => item.enabled && item.isDefault) ||
        (state.aiProfiles[id] || []).find((item) => item.enabled) ||
        null;
      profileId = profile?.id ?? null;
    }
    if (!profile) invalid('请先在 AI 接口设置中配置并启用至少一个模型');
    if (!profile.enabled) invalid('当前配置已停用，请先启用或更换配置');
    const apiKey = profile.apiKey?.trim() || '';
    if (!apiKey) invalid('当前配置尚未保存 API Key，请先到 AI 接口设置填写');
    const model = String(profile.model || '').trim();
    if (!model) invalid('当前配置缺少模型名称');
    const messages = [];
    const systemPrompt = String(profile.systemPrompt || '').trim();
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    if (Array.isArray(body.history)) {
      for (const turn of body.history.slice(-20)) {
        const role = typeof turn?.role === 'string' ? turn.role.trim() : '';
        const content = typeof turn?.content === 'string' ? turn.content.trim() : '';
        if ((role !== 'user' && role !== 'assistant') || !content || content.length > 8000) continue;
        messages.push({ role, content });
      }
    }
    messages.push({ role: 'user', content: message });
    return { baseUrl: normalizeAiBaseUrl(profile.baseUrl), profileId, model, apiKey, messages };
  };

  const buildAiChatPayload = (planned, stream) => {
    const payload = { model: planned.model, messages: planned.messages, temperature: 0.7 };
    if (planned.model === 'LongCat-2.5' && ['https://api.longcat.chat/openai', 'https://api.longcat.chat/openai/v1'].includes(planned.baseUrl.toLowerCase())) {
      payload.thinking = { type: 'disabled' };
    }
    if (stream) payload.stream = true;
    return payload;
  };

  if (method === 'POST' && p === '/api/me/ai-chat') {
    requirePermission('ai:read');
    const planned = resolveAiChat();
    const actorUsername = actor.username;
    return {
      status: 200,
      deferred: async ({ commitAudit }) => {
        const started = Date.now();
        try {
          await assertSafeAiUrl(planned.baseUrl);
          const response = await fetch(`${planned.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${planned.apiKey}`,
              'Content-Type': 'application/json',
            },
            redirect: 'error',
            body: JSON.stringify(buildAiChatPayload(planned, false)),
            signal: AbortSignal.timeout(180000),
          });
          const latencyMs = Math.max(1, Date.now() - started);
          if (!response.ok) invalid(`模型调用失败：HTTP ${response.status}`);
          const payload = await response.json();
          const first = Array.isArray(payload?.choices) ? payload.choices[0] : null;
          const reply = String(first?.message?.content ?? first?.text ?? '').trim();
          if (!reply) invalid('模型未返回有效内容');
          await commitAudit(actorUsername, 'ai:chat', planned.profileId);
          return result(200, { reply, latencyMs, model: planned.model, profileId: planned.profileId });
        } catch (error) {
          if (error?.status) throw error;
          invalid(`模型调用失败：${error.message}`);
        }
      },
    };
  }

  if (method === 'POST' && p === '/api/me/ai-chat/stream') {
    requirePermission('ai:read');
    const planned = resolveAiChat();
    const actorUsername = actor.username;
    const started = Date.now();
    const writeEvent = (res, payload) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };
    return {
      status: 200,
      stream: async (res, { commitAudit }) => {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
        });
        try {
          await assertSafeAiUrl(planned.baseUrl);
          const response = await fetch(`${planned.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${planned.apiKey}`,
              'Content-Type': 'application/json',
              Accept: 'text/event-stream',
            },
            redirect: 'error',
            body: JSON.stringify(buildAiChatPayload(planned, true)),
            signal: AbortSignal.timeout(180000),
          });
          if (!response.ok) {
            writeEvent(res, { type: 'error', message: `模型调用失败：HTTP ${response.status}` });
            res.end();
            return;
          }
          const contentType = response.headers.get('content-type') || '';
          let reply = '';
          if (contentType.includes('application/json') && !contentType.includes('event-stream')) {
            const payload = await response.json();
            const first = Array.isArray(payload?.choices) ? payload.choices[0] : null;
            reply = String(first?.message?.content ?? first?.text ?? '').trim();
            if (!reply) {
              writeEvent(res, { type: 'error', message: '模型未返回有效内容' });
              res.end();
              return;
            }
            writeEvent(res, { type: 'delta', text: reply });
          } else {
            const reader = response.body?.getReader?.();
            if (!reader) {
              writeEvent(res, { type: 'error', message: '模型未返回流式内容' });
              res.end();
              return;
            }
            const decoder = new TextDecoder();
            let buffer = '';
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                buffer += decoder.decode();
                break;
              }
              buffer += decoder.decode(value, { stream: true });
              const parts = buffer.split('\n');
              buffer = parts.pop() || '';
              for (const line of parts) {
                if (!line.startsWith('data:')) continue;
                const data = line.slice(5).trim();
                if (!data || data === '[DONE]') continue;
                let parsed;
                try { parsed = JSON.parse(data); } catch { continue; }
                const first = Array.isArray(parsed?.choices) ? parsed.choices[0] : null;
                const delta = String(first?.delta?.content ?? first?.message?.content ?? first?.text ?? '');
                if (!delta) continue;
                reply += delta;
                writeEvent(res, { type: 'delta', text: delta });
              }
            }
          }
          if (!reply.trim()) {
            writeEvent(res, { type: 'error', message: '模型未返回有效内容' });
            res.end();
            return;
          }
          await commitAudit(actorUsername, 'ai:chat', planned.profileId);
          writeEvent(res, {
            type: 'done',
            reply,
            latencyMs: Math.max(1, Date.now() - started),
            model: planned.model,
            profileId: planned.profileId,
          });
          res.end();
        } catch (error) {
          writeEvent(res, { type: 'error', message: `模型调用失败：${error.message}` });
          res.end();
        }
      },
    };
  }
  if (method === 'PUT' && p === '/api/me/ai-profiles/active') {
    requirePermission('ai:write');
    const activeProfileId = body.activeProfileId == null ? null : body.activeProfileId;
    if (activeProfileId != null) {
      if (!Number.isSafeInteger(activeProfileId)) invalid();
      const profile = (state.aiProfiles[id] || []).find((item) => item.id === activeProfileId);
      if (!profile) missing();
      if (!profile.enabled) invalid('只能激活已启用的配置');
    }
    state.aiActive[id] = activeProfileId;
    audit('ai:activate', activeProfileId ?? '');
    return result(200, aiProfilesView(state, id));
  }
  const aiMatch = /^\/api\/me\/ai-profiles\/(\d+)(?:\/(test))?$/.exec(p);
  if (aiMatch) {
    const profileId = Number(aiMatch[1]);
    const profile = (state.aiProfiles[id] || []).find((item) => item.id === profileId);
    if (!profile) missing();
    if (aiMatch[2] === 'test' && method === 'POST') {
      requirePermission('ai:write');
      if (!profile.apiKey?.trim()) return result(200, { ok: false, latencyMs: 0, message: '尚未保存 API Key' });
      const targetBaseUrl = normalizeAiBaseUrl(profile.baseUrl);
      const targetApiKey = profile.apiKey.trim();
      return {
        status: 200,
        deferred: async () => {
          const started = Date.now();
          try {
            await assertSafeAiUrl(targetBaseUrl);
            const response = await fetch(`${targetBaseUrl}/models`, {
              headers: { Authorization: `Bearer ${targetApiKey}` },
              redirect: 'error',
              signal: AbortSignal.timeout(20000),
            });
            const latencyMs = Date.now() - started;
            if (response.ok) return result(200, { ok: true, latencyMs, message: '连接成功' });
            return result(200, { ok: false, latencyMs, message: `服务返回 HTTP ${response.status}` });
          } catch (error) {
            if (error?.status) return result(200, { ok: false, latencyMs: Date.now() - started, message: error.message });
            return result(200, { ok: false, latencyMs: Date.now() - started, message: `连接失败：${error.message}` });
          }
        },
      };
    }
    if (method === 'PUT') {
      requirePermission('ai:write');
      const input = await validateAiProfileInputSafe(body, profile);
      Object.assign(profile, input, { updatedAt: now() });
      if (profile.isDefault) for (const item of state.aiProfiles[id]) if (item.id !== profile.id) item.isDefault = false;
      if (state.aiActive[id] === profile.id && !profile.enabled) state.aiActive[id] = null;
      audit('ai:update', profile.id);
      return result(200, publicAiProfile(profile));
    }
    if (method === 'DELETE') {
      requirePermission('ai:write');
      state.aiProfiles[id] = state.aiProfiles[id].filter((item) => item.id !== profile.id);
      if (state.aiActive[id] === profile.id) state.aiActive[id] = null;
      audit('ai:delete', profile.id);
      return result(204);
    }
  }
  const aiStudio = dispatchAiStudio(state, req, url, body, {
    actor,
    audit,
    userId: id,
    requirePermission,
    result,
    text,
  });
  if (aiStudio) return aiStudio;

  if (method === 'PUT' && p === '/api/me/profile') {
    if (!text(body.displayName, 80) || !email(body.email)) invalid();
    Object.assign(state.users.find(u => u.id === id), { displayName: body.displayName, email: body.email }); audit('profile:update', id); return result(204);
  }
  if (method === 'PUT' && p === '/api/me/password') {
    if (!text(body.currentPassword, 128) || !text(body.newPassword, 128)) invalid();
    const user = state.users.find(u => u.id === id);
    if (Buffer.byteLength(body.currentPassword) > 72 || !matches(body.currentPassword, user.password)) invalid('当前密码不正确');
    user.password = passwordHash(body.newPassword); user.authVersion++; audit('profile:password', id); invalidate(); return result(204);
  }
  if (method === 'GET' && p === '/api/admin/dashboard') { requirePermission('dashboard:read'); return result(200, { users: state.users.length, enabledUsers: state.users.filter(u => u.enabled).length, roles: state.roles.length, menus: state.menus.length }); }
  if (method === 'GET' && p === '/api/admin/plugins') {
    requirePermission('menus:read');
    return result(200, adminPlugins());
  }
  if (method === 'GET' && p === '/api/admin/webhooks') {
    requirePermission('audit:read');
    return result(200, adminWebhooks());
  }
  if (method === 'GET' && p === '/api/admin/message-channels') {
    requirePermission('menus:read');
    return result(200, adminMessageChannels());
  }
  if (method === 'GET' && p === '/api/admin/observability/health') {
    requirePermission('audit:read');
    return result(200, {
      status: 'UP',
      database: { ok: true, mode: 'sqlite' },
      sessionStore: { mode: 'sqlite', listable: true },
      rateLimit: { activeKeys: Object.keys(state.attempts).length, maxKeys: 10000 },
    });
  }
  if (method === 'GET' && p === '/api/admin/sessions') {
    requirePermission('sessions:read');
    const items = Object.entries(state.sessions)
      .filter(([, sessionRow]) => sessionRow.userId)
      .map(([sessionId, sessionRow]) => {
        const user = state.users.find((item) => item.id === sessionRow.userId);
        return {
          id: sessionHandle(sessionId),
          userId: sessionRow.userId,
          username: user?.username || '',
          displayName: user?.displayName || '',
          expiresAt: new Date(sessionRow.expires).toISOString(),
          current: sessionId === sid,
        };
      });
    return result(200, { items });
  }
  if (method === 'DELETE' && p.startsWith('/api/admin/sessions/')) {
    requirePermission('sessions:write');
    let handle;
    try { handle = decodeURIComponent(p.slice('/api/admin/sessions/'.length)); } catch { fail(400, 'VALIDATION', '会话标识无效'); }
    const matched = Object.keys(state.sessions).find((key) => state.sessions[key]?.userId && sessionHandle(key) === handle);
    if (!handle || !matched) fail(404, 'NOT_FOUND', '会话不存在');
    if (matched === sid) fail(409, 'CURRENT_SESSION', '不能强制下线当前会话');
    delete state.sessions[matched];
    audit('sessions:revoke', handle);
    return result(204);
  }
  if (method === 'GET' && p === '/api/admin/audit') {
    requirePermission('audit:read');
    const actorQ = String(url.searchParams.get('actor') || '').trim().toLowerCase();
    const actionQ = String(url.searchParams.get('action') || '').trim().toLowerCase();
    const fromQ = url.searchParams.get('from');
    const toQ = url.searchParams.get('to');
    const pageRaw = url.searchParams.get('page');
    const page = pageRaw == null || pageRaw === '' ? 0 : Math.max(1, Number(pageRaw) || 1);
    const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size') || 20) || 20));
    let rows = [...state.audit].reverse();
    if (actorQ) rows = rows.filter((item) => item.actor.toLowerCase().includes(actorQ));
    if (actionQ) rows = rows.filter((item) => item.action.toLowerCase().includes(actionQ));
    if (fromQ) rows = rows.filter((item) => item.createdAt >= fromQ);
    if (toQ) rows = rows.filter((item) => item.createdAt <= toQ);
    if (!page) return result(200, rows.slice(0, 30));
    const total = rows.length;
    const start = (page - 1) * size;
    return result(200, { items: rows.slice(start, start + size), total, page, size });
  }
  if (method === 'GET' && p === '/api/admin/role-options') { requirePermission('users:read'); return result(200, state.roles.filter(r=>r.enabled!==false).map(({ code, name }) => ({ code, name }))); }
  if (method === 'GET' && ['/api/admin/permissions', '/api/admin/permission-options'].includes(p)) { requirePermission(...(p.endsWith('permission-options') ? ['roles:read', 'menus:read'] : ['roles:read'])); return result(200, PERMISSIONS); }
  const match = /^\/api\/admin\/(users|roles|menus)(?:\/(\d+))?$/.exec(p);
  if (!match) return missing();
  const [, collection, rawId] = match; const rowId = rawId ? Number(rawId) : null;
  if ((method === 'GET' || method === 'POST') && rowId !== null || ['PUT', 'DELETE'].includes(method) && rowId === null) return missing();
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) return missing();
  requirePermission(`${collection}:${method === 'GET' ? 'read' : method === 'DELETE' ? 'delete' : 'write'}`);
  const list = state[collection]; const existing = list.find(v => v.id === rowId);
  if (method === 'GET') {
    if (collection === 'users') {
      const q = url.searchParams.get('q') || '', page = Number(url.searchParams.get('page') || 1), size = Number(url.searchParams.get('size') || 10), enabled = url.searchParams.get('enabled');
      if (q.length > 80 || !Number.isInteger(page) || page < 1 || page > 100000 || !Number.isInteger(size) || size < 1 || size > 100 || (enabled !== null && !['true', 'false'].includes(enabled))) invalid('分页参数无效');
      const phone=url.searchParams.get('phone') || '', dept=url.searchParams.get('deptId');
      if(phone.length>32 || (dept!==null && (!/^\d+$/.test(dept) || Number(dept)<1)))invalid();
      const filtered = list.filter(u => (u.phone || '').includes(phone) && (dept===null || u.deptId===Number(dept)) && (u.username.toLowerCase().includes(q.toLowerCase()) || u.displayName.toLowerCase().includes(q.toLowerCase())) && (enabled === null || u.enabled === (enabled === 'true')));
      return result(200, { items: filtered.slice((page - 1) * size, page * size).map(({ password, authVersion, ...u }) => ({ ...u, roles: [...u.roles].sort() })), total: filtered.length, page, size });
    }
    return result(200, collection === 'menus' ? [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id) : list.map(r => ({ ...r, permissions: [...r.permissions].sort() })));
  }
  if (method === 'DELETE') {
    if (collection === 'users' && (rowId === id || existing?.roles.includes('admin'))) fail(409, 'PROTECTED_ADMIN', '不能删除当前账号或超级管理员');
    if (!existing) return missing();
    if (collection === 'roles' && (existing.builtIn || state.users.some(u => u.roles.includes(existing.code)))) fail(409, 'ROLE_IN_USE', '内置角色或已分配的角色不能删除');
    if (collection === 'menus' && list.some(m => m.parentId === rowId)) fail(409, 'MENU_HAS_CHILDREN', '请先删除子菜单');
    list.splice(list.indexOf(existing), 1); if (collection === 'users') delete state.settings[rowId]; audit(`${collection}:delete`, rowId); return result(204);
  }
  if (rowId !== null && !existing) return missing();
  let value;
  if (collection === 'users') {
    validateUser(body); const roles = grantRoles(body.roles);
    if (list.some(u => u.id !== rowId && u.username === body.username)) conflict();
    if (existing?.roles.includes('admin') && (!actor.roles.includes('admin') || !body.enabled || !roles.includes('admin'))) fail(409, 'PROTECTED_ADMIN', '不能停用超级管理员或移除其管理员角色');
    if (rowId === id && !body.enabled) invalid('不能停用当前登录账号');
    const newPassword = typeof body.password === 'string' && body.password.trim().length > 0;
    const password = !existing || newPassword ? passwordHash(body.password) : existing.password;
    value = { id: rowId || state.next.users++, username: body.username, displayName: body.displayName, email: body.email, enabled: body.enabled, roles, password, authVersion: (existing?.authVersion || 1) + (existing && (newPassword || existing.enabled!==body.enabled || JSON.stringify([...existing.roles].sort())!==JSON.stringify([...roles].sort())) ? 1 : 0), createdAt: existing?.createdAt || now(), ...pcUserFields(state,body,existing) };
  } else if (collection === 'roles') {
    validateRole(body); grantPermissions(body.permissions);
    if (body.code === 'admin' || existing?.builtIn) fail(409, 'PROTECTED_ROLE', '内置管理员角色不能修改或重复创建');
    if (list.some(r => r.id !== rowId && r.code === body.code)) conflict();
    value = { id: rowId || state.next.roles++, code: body.code, name: body.name, builtIn: false, permissions: [...new Set(body.permissions)], ...pcRoleFields(state,actor,body,existing) };
    // User assignments follow a renamed role just as relational foreign keys do.
    if (existing && existing.code !== value.code) for (const u of state.users) u.roles = u.roles.map(r => r === existing.code ? value.code : r);
  } else {
    validateMenu(body); const permission = body.permission?.trim() ? body.permission : null;
    if (permission) grantPermissions([permission]);
    if (list.some(m => m.id !== rowId && m.path === body.path)) conflict();
    const seen = new Set(); let parent = body.parentId;
    while (parent != null) { if (parent === rowId || seen.has(parent)) invalid('菜单层级不能形成循环'); seen.add(parent); const ancestor = list.find(m => m.id === parent); if (!ancestor) invalid('父菜单不存在'); parent = ancestor.parentId; }
    value = { id: rowId || state.next.menus++, parentId: body.parentId ?? null, path: body.path, title: body.title, icon: body.icon, permission, sortOrder: body.sortOrder, visible: body.visible, pageKey: body.pageKey, ...pcMenuFields(state,actor,body,existing) };
  }
  if (existing) list[list.indexOf(existing)] = value; else { list.push(value); if(collection==='menus') for(const r of state.roles)if(r.builtIn)r.menuIds.push(value.id); }
  audit(`${collection}:${collection === 'users' ? existing ? 'update' : 'create' : 'save'}`, value.id);
  return result(existing ? 204 : 201, existing ? undefined : { id: value.id });
}
// PC system administration schema v2. Existing v1 files migrate transactionally.

function pcDispatch(s,req,url,b,{actor,audit,grantRoles,invalidate}) {
  const p=url.pathname,method=req.method,uid=Number(actor.id);
  const permit=(...codes)=>{if(!codes.some(c=>actor.permissions.includes(c)))forbidden();};
  if(p==='/api/admin/department-options' && method==='GET'){permit('users:read','departments:read');return{status:200,value:s.departments.filter(d=>d.enabled).sort((a,b)=>a.sortOrder-b.sortOrder || a.id-b.id)};}
  const dm=/^\/api\/admin\/departments(?:\/(\d+))?$/.exec(p);
  if(dm){const id=dm[1]?Number(dm[1]):null;permit(`departments:${method==='GET'?'read':method==='DELETE'?'delete':'write'}`);const old=s.departments.find(d=>d.id===id);
    if(method==='GET' && id===null)return{status:200,value:[...s.departments].sort((a,b)=>a.sortOrder-b.sortOrder || a.id-b.id)};
    if(id!==null && !old)missing();
    if(method==='DELETE' && old){if(s.departments.some(d=>d.parentId===id)||s.users.some(u=>u.deptId===id))fail(409,'DEPARTMENT_IN_USE','部门仍有子部门或用户引用');s.departments.splice(s.departments.indexOf(old),1);audit('departments:delete',id);return{status:204};}
    if((method==='POST'&&id===null)||(method==='PUT'&&old)){const parentId=b.parentId??null,name=b.name,sortOrder=b.sortOrder,enabled=b.enabled,leader=optionalText(b,'leader',80,old?.leader || ''),phone=optionalText(b,'phone',32,old?.phone || ''),emailAddress=optionalText(b,'email',254,old?.email || ''),remark=optionalText(b,'remark',500,old?.remark || '');if(!text(name,100)||!Number.isInteger(sortOrder)||sortOrder<0||sortOrder>9999||typeof enabled!=='boolean'||(parentId!==null&&!Number.isSafeInteger(parentId))||!/^[0-9+(). -]*$/.test(phone)||(emailAddress&&!email(emailAddress)))invalid();let parent=parentId;const seen=new Set();while(parent!==null){if(parent===id||seen.has(parent))invalid('部门层级不能形成循环');seen.add(parent);const ancestor=s.departments.find(d=>d.id===parent);if(!ancestor)invalid('父部门不存在');parent=ancestor.parentId;}const value={id:id||s.next.departments++,parentId,name,sortOrder,enabled,leader,phone,email:emailAddress,remark,createdAt:old?.createdAt||now()};if(old)s.departments[s.departments.indexOf(old)]=value;else s.departments.push(value);audit('departments:save',value.id);return{status:old?204:201,value:old?undefined:{id:value.id}};}missing();
  }
  if(p==='/api/admin/users/batch-delete' && method==='POST'){permit('users:delete');if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>100||b.ids.some(id=>!Number.isSafeInteger(id)||id<1))invalid();const ids=[...new Set(b.ids)];for(const id of ids){const u=s.users.find(v=>v.id===id);if(!u)missing();if(id===uid||u.roles.includes('admin'))fail(409,'PROTECTED_ADMIN','不能删除当前账号或超级管理员');}s.users=s.users.filter(u=>!ids.includes(u.id));for(const id of ids){delete s.settings[id];audit('users:delete',id);}return{status:204};}
  const um=/^\/api\/admin\/users\/(\d+)\/(roles|status|password)$/.exec(p);
  if(um && method==='PUT'){permit('users:write');const id=Number(um[1]),u=s.users.find(v=>v.id===id);if(!u)missing();const admin=u.roles.includes('admin');
    if(um[2]==='roles'){if(!Array.isArray(b.roles)||b.roles.length<1||b.roles.length>20||!b.roles.every(v=>text(v,64)))invalid();const roles=grantRoles(b.roles);if(admin&&(!actor.roles.includes('admin')||!roles.includes('admin')))fail(409,'PROTECTED_ADMIN','不能移除管理员角色');u.roles=roles;}
    if(um[2]==='status'){if(typeof b.enabled!=='boolean')invalid();if(admin&&(!actor.roles.includes('admin')||!b.enabled))fail(409,'PROTECTED_ADMIN','不能停用超级管理员');if(id===uid&&!b.enabled)invalid('不能停用当前账号');u.enabled=b.enabled;}
    if(um[2]==='password'){if(admin&&!actor.roles.includes('admin'))forbidden();u.password=passwordHash(b.newPassword);}
    u.authVersion++;audit(`users:${um[2]}`,id);if(id===uid)invalidate();return{status:204};
  }
  const rm=/^\/api\/admin\/roles\/(\d+)\/menus$/.exec(p);
  if(rm){const role=s.roles.find(v=>v.id===Number(rm[1]));if(!role)missing();if(method==='GET'){permit('roles:read');const menus=pcMenus(s,actor);return{status:200,value:{menuIds:role.menuIds.filter(id=>menus.some(m=>m.id===id)),menus}};}
    if(method==='PUT'){permit('roles:write');if(role.builtIn)fail(409,'PROTECTED_ROLE','内置管理员角色不能修改');const ids=grantMenuIds(s,actor,b.menuIds);if(b.permissions!==undefined){if(!Array.isArray(b.permissions)||b.permissions.length>100||b.permissions.some(p=>!text(p,64)||!CODES.includes(p)))invalid();if(b.permissions.some(p=>!actor.permissions.includes(p)))forbidden();role.permissions=[...new Set(b.permissions)];}role.menuIds=ids;audit('roles:menus',role.id);return{status:204};}missing();}
  return null;
}

export { dispatch, pcDispatch };
