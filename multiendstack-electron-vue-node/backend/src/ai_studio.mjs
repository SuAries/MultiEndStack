/** AI Studio (contract v4). */
import { invalid, missing, now, text } from './errors.mjs';

/** `text()` is a boolean validator; use this when a string value is needed. */
function fieldText(body, key, max, fallback) {
  if (body[key] === undefined || body[key] === null) return fallback;
  const value = body[key];
  if (typeof value !== 'string' || [...value].length > max) invalid();
  return value;
}

export const AI_STUDIO_TOOLS = [
  {
    name: 'list_recent_audit',
    description: '查询近期管理审计记录（只读）',
    parametersJson: '{"type":"object","properties":{"limit":{"type":"integer","minimum":1,"maximum":30}},"required":[]}',
  },
  {
    name: 'get_dashboard_counts',
    description: '读取工作台统计数字（用户/角色/菜单数量）',
    parametersJson: '{"type":"object","properties":{},"required":[]}',
  },
];

export function aiStudioEnabled() {
  return process.env.MULTIENDSTACK_FEATURE_AI_STUDIO === 'true';
}

export function ensureAiStudioSupport(s) {
  s.aiPrompts ||= {};
  s.aiKnowledge ||= {};
  s.aiCalls ||= {};
  s.next.aiPrompts ||= Math.max(1, ...Object.values(s.aiPrompts).flatMap((list) => list.map((item) => item.id + 1)), 1);
  s.next.aiKnowledge ||= Math.max(1, ...Object.values(s.aiKnowledge).flatMap((list) => list.map((item) => item.id + 1)), 1);
  s.next.aiCalls ||= Math.max(1, ...Object.values(s.aiCalls).flatMap((list) => list.map((item) => item.id + 1)), 1);
  if (!aiStudioEnabled()) return;
  if (s.menus.some((menu) => menu.path === '/ai/studio')) return;
  const admin = s.roles.find((role) => role.code === 'admin');
  const id = s.next.menus++;
  s.menus.push({
    id,
    parentId: null,
    path: '/ai/studio',
    title: 'AI Studio',
    icon: 'settings',
    permission: 'ai:read',
    sortOrder: 56,
    visible: true,
    pageKey: 'ai-studio',
    type: 'page',
    meta: {},
  });
  if (admin) admin.menuIds = [...new Set([...(admin.menuIds || []), id])].sort((a, b) => a - b);
}

function requireAiStudioMutate() {
  if (!aiStudioEnabled()) missing();
}

function promptList(state, userId) {
  if (!aiStudioEnabled()) return { items: [] };
  return { items: [...(state.aiPrompts[userId] || [])] };
}

function knowledgeList(state, userId) {
  if (!aiStudioEnabled()) return { items: [] };
  return { items: [...(state.aiKnowledge[userId] || [])] };
}

function callsPage(state, userId, page, size) {
  const p = page < 1 ? 1 : page;
  const sz = size < 1 ? 20 : Math.min(size, 100);
  if (!aiStudioEnabled()) return { items: [], total: 0, page: p, size: sz };
  const items = [...(state.aiCalls[userId] || [])].sort((a, b) => b.id - a.id);
  const total = items.length;
  const start = (p - 1) * sz;
  return { items: items.slice(start, start + sz), total, page: p, size: sz };
}

export function dispatchAiStudio(state, req, url, body, { actor, audit, userId, requirePermission, result, text }) {
  const p = url.pathname;
  const method = req.method;

  if (p === '/api/me/ai-studio/prompts') {
    if (method === 'GET') {
      requirePermission('ai:read');
      return result(200, promptList(state, userId));
    }
    if (method === 'POST') {
      requireAiStudioMutate();
      requirePermission('ai:write');
      if (!text(body.name, 80) || !text(body.content, 4000)) invalid();
      const variablesJson = fieldText(body, 'variablesJson', 4000, '{}') || '{}';
      const list = state.aiPrompts[userId] || (state.aiPrompts[userId] = []);
      const created = {
        id: state.next.aiPrompts++,
        name: body.name.trim(),
        content: body.content,
        variablesJson,
        updatedAt: now(),
      };
      list.push(created);
      audit('ai-studio:prompt:create', created.id);
      return result(201, created);
    }
  }

  const promptMatch = /^\/api\/me\/ai-studio\/prompts\/(\d+)$/.exec(p);
  if (promptMatch) {
    requireAiStudioMutate();
    const id = Number(promptMatch[1]);
    const list = state.aiPrompts[userId] || [];
    const row = list.find((item) => item.id === id);
    if (!row) missing();
    if (method === 'PUT') {
      requirePermission('ai:write');
      if (!text(body.name, 80) || !text(body.content, 4000)) invalid();
      const variablesJson = fieldText(body, 'variablesJson', 4000, '{}') || '{}';
      Object.assign(row, { name: body.name.trim(), content: body.content, variablesJson, updatedAt: now() });
      audit('ai-studio:prompt:update', id);
      return result(200, row);
    }
    if (method === 'DELETE') {
      requirePermission('ai:write');
      state.aiPrompts[userId] = list.filter((item) => item.id !== id);
      audit('ai-studio:prompt:delete', id);
      return result(204);
    }
  }

  if (p === '/api/me/ai-studio/knowledge') {
    if (method === 'GET') {
      requirePermission('ai:read');
      return result(200, knowledgeList(state, userId));
    }
    if (method === 'POST') {
      requireAiStudioMutate();
      requirePermission('ai:write');
      if (!text(body.name, 80) || !text(body.sourceUri, 500)) invalid();
      const note = fieldText(body, 'note', 500, '');
      const list = state.aiKnowledge[userId] || (state.aiKnowledge[userId] = []);
      const created = {
        id: state.next.aiKnowledge++,
        name: body.name.trim(),
        sourceUri: body.sourceUri.trim(),
        note,
        updatedAt: now(),
      };
      list.push(created);
      audit('ai-studio:knowledge:create', created.id);
      return result(201, created);
    }
  }

  const knowledgeMatch = /^\/api\/me\/ai-studio\/knowledge\/(\d+)$/.exec(p);
  if (knowledgeMatch && method === 'DELETE') {
    requireAiStudioMutate();
    requirePermission('ai:write');
    const id = Number(knowledgeMatch[1]);
    const list = state.aiKnowledge[userId] || [];
    if (!list.some((item) => item.id === id)) missing();
    state.aiKnowledge[userId] = list.filter((item) => item.id !== id);
    audit('ai-studio:knowledge:delete', id);
    return result(204);
  }

  if (p === '/api/me/ai-studio/calls') {
    if (method === 'GET') {
      requirePermission('ai:read');
      const page = Math.max(1, Number(url.searchParams.get('page') || 1) || 1);
      const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size') || 20) || 20));
      return result(200, callsPage(state, userId, page, size));
    }
    if (method === 'POST') {
      requireAiStudioMutate();
      requirePermission('ai:write');
      if (!text(body.model, 120) || !text(body.status, 40)) invalid();
      const latencyMs = Number(body.latencyMs);
      if (!Number.isFinite(latencyMs) || latencyMs < 0) invalid();
      const profileId = body.profileId == null ? null : Number(body.profileId);
      const promptId = body.promptId == null ? null : Number(body.promptId);
      if (profileId != null) {
        if (!(state.aiProfiles[userId] || []).some((item) => item.id === profileId)) missing();
      }
      if (promptId != null) {
        if (!(state.aiPrompts[userId] || []).some((item) => item.id === promptId)) missing();
      }
      const errorMessageRaw = fieldText(body, 'errorMessage', 500, '');
      const errorMessage = errorMessageRaw.trim() ? errorMessageRaw.trim() : null;
      const list = state.aiCalls[userId] || (state.aiCalls[userId] = []);
      const created = {
        id: state.next.aiCalls++,
        profileId,
        promptId,
        model: body.model.trim(),
        status: body.status.trim(),
        latencyMs,
        errorMessage,
        createdAt: now(),
      };
      list.push(created);
      audit('ai-studio:call:create', created.id);
      return result(201, created);
    }
  }

  if (method === 'GET' && p === '/api/me/ai-studio/tools') {
    requirePermission('ai:read');
    return result(200, { items: aiStudioEnabled() ? AI_STUDIO_TOOLS : [] });
  }

  return null;
}