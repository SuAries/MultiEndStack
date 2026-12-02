"""AI Studio contract (v4)."""
import os
import re

from apps.adminapi.runtime.errors import invalid, missing, text


def field_text(value, maximum, fallback):
    if value is None:
        return fallback
    if not isinstance(value, str) or len(value) > maximum:
        invalid()
    return value


AI_STUDIO_TOOLS = [
    dict(
        name='list_recent_audit',
        description='查询近期管理审计记录（只读）',
        parametersJson='{"type":"object","properties":{"limit":{"type":"integer","minimum":1,"maximum":30}},"required":[]}',
    ),
    dict(
        name='get_dashboard_counts',
        description='读取工作台统计数字（用户/角色/菜单数量）',
        parametersJson='{"type":"object","properties":{},"required":[]}',
    ),
]


def ai_studio_enabled():
    return os.environ.get('MULTIENDSTACK_FEATURE_AI_STUDIO') == 'true'


def ensure_ai_studio_support(state):
    state.setdefault('aiPrompts', {})
    state.setdefault('aiKnowledge', {})
    state.setdefault('aiCalls', {})
    state['next'].setdefault('aiPrompts', max([1] + [item['id'] + 1 for lst in state['aiPrompts'].values() for item in lst]))
    state['next'].setdefault('aiKnowledge', max([1] + [item['id'] + 1 for lst in state['aiKnowledge'].values() for item in lst]))
    state['next'].setdefault('aiCalls', max([1] + [item['id'] + 1 for lst in state['aiCalls'].values() for item in lst]))
    if not ai_studio_enabled():
        return
    if any(m['path'] == '/ai/studio' for m in state['menus']):
        return
    admin = next((r for r in state['roles'] if r['code'] == 'admin'), None)
    menu_id = state['next']['menus']
    state['next']['menus'] += 1
    state['menus'].append(dict(
        id=menu_id, parentId=None, path='/ai/studio', title='AI Studio', icon='settings',
        permission='ai:read', sortOrder=56, visible=True, pageKey='ai-studio', type='page', meta={},
    ))
    if admin:
        admin['menuIds'] = sorted(set(admin.get('menuIds', []) + [menu_id]))


def dispatch_ai_studio(state, method, path, body, query, *, uid, require_permission, text, now, audit):
    if path == '/api/me/ai-studio/prompts':
        if method == 'GET':
            require_permission('ai:read')
            items = [] if not ai_studio_enabled() else list(state['aiPrompts'].get(uid, []))
            return 200, dict(items=items)
        if method == 'POST':
            if not ai_studio_enabled():
                missing()
            require_permission('ai:write')
            if not text(body.get('name'), 80) or not text(body.get('content'), 4000):
                invalid()
            variables_json = field_text(body.get('variablesJson'), 4000, '{}') or '{}'
            created = dict(
                id=state['next']['aiPrompts'],
                name=body['name'].strip(),
                content=body['content'],
                variablesJson=variables_json,
                updatedAt=now(),
            )
            state['next']['aiPrompts'] += 1
            state['aiPrompts'].setdefault(uid, []).append(created)
            audit('ai-studio:prompt:create', created['id'])
            return 201, created

    prompt_match = re.fullmatch(r'/api/me/ai-studio/prompts/(\d+)', path)
    if prompt_match:
        if not ai_studio_enabled():
            missing()
        row_id = int(prompt_match.group(1))
        rows = state['aiPrompts'].get(uid, [])
        row = next((item for item in rows if item['id'] == row_id), None)
        if not row:
            missing()
        if method == 'PUT':
            require_permission('ai:write')
            if not text(body.get('name'), 80) or not text(body.get('content'), 4000):
                invalid()
            row.update(
                name=body['name'].strip(),
                content=body['content'],
                variablesJson=field_text(body.get('variablesJson'), 4000, '{}') or '{}',
                updatedAt=now(),
            )
            audit('ai-studio:prompt:update', row_id)
            return 200, row
        if method == 'DELETE':
            require_permission('ai:write')
            state['aiPrompts'][uid] = [item for item in rows if item['id'] != row_id]
            audit('ai-studio:prompt:delete', row_id)
            return 204, None

    if path == '/api/me/ai-studio/knowledge':
        if method == 'GET':
            require_permission('ai:read')
            items = [] if not ai_studio_enabled() else list(state['aiKnowledge'].get(uid, []))
            return 200, dict(items=items)
        if method == 'POST':
            if not ai_studio_enabled():
                missing()
            require_permission('ai:write')
            if not text(body.get('name'), 80) or not text(body.get('sourceUri'), 500):
                invalid()
            created = dict(
                id=state['next']['aiKnowledge'],
                name=body['name'].strip(),
                sourceUri=body['sourceUri'].strip(),
                note=field_text(body.get('note'), 500, ''),
                updatedAt=now(),
            )
            state['next']['aiKnowledge'] += 1
            state['aiKnowledge'].setdefault(uid, []).append(created)
            audit('ai-studio:knowledge:create', created['id'])
            return 201, created

    knowledge_match = re.fullmatch(r'/api/me/ai-studio/knowledge/(\d+)', path)
    if knowledge_match and method == 'DELETE':
        if not ai_studio_enabled():
            missing()
        require_permission('ai:write')
        row_id = int(knowledge_match.group(1))
        rows = state['aiKnowledge'].get(uid, [])
        if not any(item['id'] == row_id for item in rows):
            missing()
        state['aiKnowledge'][uid] = [item for item in rows if item['id'] != row_id]
        audit('ai-studio:knowledge:delete', row_id)
        return 204, None

    if path == '/api/me/ai-studio/calls':
        page = max(1, int(query.get('page') or 1))
        size = min(100, max(1, int(query.get('size') or 20)))
        if method == 'GET':
            require_permission('ai:read')
            if not ai_studio_enabled():
                return 200, dict(items=[], total=0, page=page, size=size)
            items = sorted(state['aiCalls'].get(uid, []), key=lambda item: item['id'], reverse=True)
            total = len(items)
            start = (page - 1) * size
            return 200, dict(items=items[start:start + size], total=total, page=page, size=size)
        if method == 'POST':
            if not ai_studio_enabled():
                missing()
            require_permission('ai:write')
            if not text(body.get('model'), 120) or not text(body.get('status'), 40):
                invalid()
            try:
                latency = int(body.get('latencyMs'))
            except (TypeError, ValueError):
                invalid()
            if latency < 0:
                invalid()
            profile_id = body.get('profileId')
            prompt_id = body.get('promptId')
            if profile_id is not None:
                profile_id = int(profile_id)
                if not any(item['id'] == profile_id for item in state['aiProfiles'].get(uid, [])):
                    missing()
            if prompt_id is not None:
                prompt_id = int(prompt_id)
                if not any(item['id'] == prompt_id for item in state['aiPrompts'].get(uid, [])):
                    missing()
            created = dict(
                id=state['next']['aiCalls'],
                profileId=profile_id,
                promptId=prompt_id,
                model=body['model'].strip(),
                status=body['status'].strip(),
                latencyMs=latency,
                errorMessage=(lambda raw: raw.strip() or None)(field_text(body.get('errorMessage'), 500, '')),
                createdAt=now(),
            )
            state['next']['aiCalls'] += 1
            state['aiCalls'].setdefault(uid, []).append(created)
            audit('ai-studio:call:create', created['id'])
            return 201, created

    if method == 'GET' and path == '/api/me/ai-studio/tools':
        require_permission('ai:read')
        return 200, dict(items=AI_STUDIO_TOOLS if ai_studio_enabled() else [])

    return None