"""Request dispatch for /api routes."""
import copy
import hashlib
import hmac
import json
import os
import re
import secrets
import time


def _session_handle(session_id):
    return hashlib.sha256(f'session-handle:{session_id}'.encode()).hexdigest()[:32]
from datetime import datetime, timezone
from urllib.parse import parse_qs, unquote, urlsplit
from apps.adminapi.runtime.config import CODES, COOKIE_NAME, DEFAULT_SETTINGS, PERMISSIONS, SESSION_TTL
from apps.adminapi.runtime.db import load_state, save_state
from apps.adminapi.runtime.errors import ApiError, conflict, email, fail, forbidden, invalid, missing, now, text
from apps.adminapi.runtime.security import DUMMY_HASH, matches, password_hash
from apps.adminapi.runtime.ai_studio import dispatch_ai_studio
from apps.adminapi.runtime.stage_cd import admin_message_channels, admin_plugins, admin_webhooks, copilot_chat, sso_providers
from apps.adminapi.runtime.service import (
    actor_for, ai_profiles_view, grant_menu_ids, normalize_ai_base_url, optional_text,
    pc_menu_fields, pc_menus, pc_role_fields, pc_user_fields, public_ai_profile, role_permissions, my_notifications,
    ai_chat, ai_chat_stream, plan_ai_chat, probe_ai_models, test_ai_connection, test_ai_profile,
    trusted_external, validate_ai_profile_input, validate_menu, validate_role, validate_user,
)

def pc_dispatch(state, handler, parsed, body, actor, uid, audit, grant_roles, invalidate):
    p, method = parsed.path, handler.command

    def require_permission(*codes):
        if not any(c in actor['permissions'] for c in codes):
            forbidden()

    if p == '/api/admin/department-options' and method == 'GET':
        require_permission('users:read', 'departments:read')
        return 200, sorted([d for d in state['departments'] if d['enabled']], key=lambda d: (d['sortOrder'], d['id']))
    match = re.fullmatch(r'/api/admin/departments(?:/(\d+))?', p)
    if match:
        row_id = int(match.group(1)) if match.group(1) else None
        require_permission(f"departments:{'read' if method == 'GET' else 'delete' if method == 'DELETE' else 'write'}")
        old = next((d for d in state['departments'] if d['id'] == row_id), None) if row_id else None
        if method == 'GET' and row_id is None:
            return 200, sorted(state['departments'], key=lambda d: (d['sortOrder'], d['id']))
        if row_id is not None and old is None:
            missing()
        if method == 'DELETE' and old:
            if any(d['parentId'] == row_id for d in state['departments']) or any(u.get('deptId') == row_id for u in state['users']):
                fail(409, 'DEPARTMENT_IN_USE', '部门仍有子部门或用户引用')
            state['departments'].remove(old)
            audit('departments:delete', row_id)
            return 204, None
        if (method == 'POST' and row_id is None) or (method == 'PUT' and old):
            parent_id = body.get('parentId', old['parentId'] if old else None)
            leader = optional_text(body, 'leader', 80, (old or {}).get('leader', ''))
            phone = optional_text(body, 'phone', 32, (old or {}).get('phone', ''))
            email_address = optional_text(body, 'email', 254, (old or {}).get('email', ''))
            remark = optional_text(body, 'remark', 500, (old or {}).get('remark', ''))
            if not text(body.get('name'), 100) or type(body.get('sortOrder')) is not int or not 0 <= body['sortOrder'] <= 9999 or type(body.get('enabled')) is not bool or not re.fullmatch(r'^[0-9+(). -]*$', phone) or (email_address and not email(email_address)):
                invalid()
            ancestor, seen = parent_id, set()
            while ancestor is not None:
                if ancestor == row_id or ancestor in seen:
                    invalid('部门层级不能形成循环')
                seen.add(ancestor)
                parent = next((d for d in state['departments'] if d['id'] == ancestor), None)
                if parent is None:
                    invalid('父部门不存在')
                ancestor = parent['parentId']
            if row_id is None:
                new_id = state['next']['departments']
                state['next']['departments'] += 1
            else:
                new_id = row_id
            value = dict(id=new_id, parentId=parent_id, name=body['name'], sortOrder=body['sortOrder'], enabled=body['enabled'], leader=leader, phone=phone, email=email_address, remark=remark, createdAt=(old or {}).get('createdAt', now()))
            if old:
                state['departments'][state['departments'].index(old)] = value
                audit('departments:save', new_id)
                return 204, None
            state['departments'].append(value)
            audit('departments:save', new_id)
            return 201, dict(id=new_id)
        missing()
    if p == '/api/admin/users/batch-delete' and method == 'POST':
        require_permission('users:delete')
        ids = body.get('ids')
        if not isinstance(ids, list) or not 1 <= len(ids) <= 100 or any(type(i) is not int or i < 1 for i in ids):
            invalid()
        ids = sorted(set(ids))
        for row in ids:
            user = next((u for u in state['users'] if u['id'] == row), None)
            if user is None:
                missing()
            if row == uid or 'admin' in user['roles']:
                fail(409, 'PROTECTED_ADMIN', '不能删除当前账号或超级管理员')
        state['users'] = [u for u in state['users'] if u['id'] not in ids]
        for row in ids:
            state['settings'].pop(str(row), None)
            state['aiProfiles'].pop(row, None)
            state['aiActive'].pop(row, None)
            audit('users:delete', row)
        return 204, None
    user_match = re.fullmatch(r'/api/admin/users/(\d+)/(roles|status|password)', p)
    if user_match and method == 'PUT':
        require_permission('users:write')
        row = int(user_match.group(1))
        user = next((u for u in state['users'] if u['id'] == row), None)
        if user is None:
            missing()
        is_admin = 'admin' in user['roles']
        if user_match.group(2) == 'roles':
            roles = body.get('roles')
            if not isinstance(roles, list) or not 1 <= len(roles) <= 20 or not all(text(r, 64) for r in roles):
                invalid()
            roles = grant_roles(roles)
            if is_admin and ('admin' not in actor['roles'] or 'admin' not in roles):
                fail(409, 'PROTECTED_ADMIN', '不能移除管理员角色')
            user['roles'] = roles
        elif user_match.group(2) == 'status':
            if type(body.get('enabled')) is not bool:
                invalid()
            if is_admin and ('admin' not in actor['roles'] or not body['enabled']):
                fail(409, 'PROTECTED_ADMIN', '不能停用超级管理员')
            if row == uid and not body['enabled']:
                invalid('不能停用当前登录账号')
            user['enabled'] = body['enabled']
        else:
            if is_admin and 'admin' not in actor['roles']:
                forbidden()
            user['password'] = password_hash(body['newPassword'])
        user['authVersion'] += 1
        audit(f"users:{user_match.group(2)}", row)
        if row == uid:
            invalidate()
        return 204, None
    role_match = re.fullmatch(r'/api/admin/roles/(\d+)/menus', p)
    if role_match:
        role = next((r for r in state['roles'] if r['id'] == int(role_match.group(1))), None)
        if role is None:
            missing()
        if method == 'GET':
            require_permission('roles:read')
            accessible = pc_menus(state, actor)
            allowed = {m['id'] for m in accessible}
            return 200, dict(menuIds=[mid for mid in role.get('menuIds', []) if mid in allowed], menus=accessible)
        if method == 'PUT':
            require_permission('roles:write')
            if role['builtIn']:
                fail(409, 'PROTECTED_ROLE', '内置管理员角色不能修改')
            role['menuIds'] = grant_menu_ids(state, actor, body['menuIds'])
            if 'permissions' in body:
                permissions = body['permissions']
                if not isinstance(permissions, list) or len(permissions) > 100 or not all(text(p, 64) and p in CODES for p in permissions):
                    invalid()
                if any(p not in actor['permissions'] for p in permissions):
                    forbidden()
                role['permissions'] = list(dict.fromkeys(permissions))
            audit('roles:menus', role['id'])
            return 204, None
        missing()
    return None


def dispatch(state, handler, parsed, body):
    p, method = parsed.path, handler.command
    timestamp = int(time.time() * 1000)
    cookie = next((c.strip()[len(COOKIE_NAME) + 1:] for c in handler.headers.get('Cookie', '').split(';') if c.strip().startswith(COOKIE_NAME + '=')), '')
    sid = cookie if re.fullmatch('[a-f0-9]{64}', cookie) else ''
    for key in list(state['sessions']):
        if state['sessions'][key]['expires'] <= timestamp:
            del state['sessions'][key]
    session = state['sessions'].get(sid)

    def set_cookie(value):
        handler.cookie = f"{COOKIE_NAME}={value}; Path=/; HttpOnly; SameSite=Lax" + ('; Secure' if os.environ.get('MULTIENDSTACK_COOKIE_SECURE') == 'true' else '') + ('' if value else '; Max-Age=0')

    def invalidate():
        nonlocal session
        state['sessions'].pop(sid, None)
        session = None
        set_cookie('')

    actor = actor_for(state, session['userId']) if session and session.get('userId') else None
    if session and session.get('userId') and (not actor or next(u for u in state['users'] if u['id'] == session['userId'])['authVersion'] != session['authVersion']):
        invalidate()
        actor = None
    if session:
        session['expires'] = timestamp + SESSION_TTL

    def audit(action, target):
        state['audit'].append(dict(actor=actor['username'] if actor else 'system', action=action, target=str(target), createdAt=now()))

    def grant_permissions(codes):
        if any(c not in CODES for c in codes):
            invalid('存在未知权限标识')
        if any(c not in actor['permissions'] for c in codes):
            forbidden()

    def grant_roles(codes):
        unique = list(dict.fromkeys(codes))
        for code in unique:
            role = next((r for r in state['roles'] if r['code'] == code), None)
            if role is None:
                invalid('角色不存在')
            if role['builtIn'] and 'admin' not in actor['roles']:
                forbidden()
            grant_permissions(role_permissions(state, role))
            grant_menu_ids(state, actor, role.get('menuIds', []))
        return unique

    def require_permission(*codes):
        if not any(c in actor['permissions'] for c in codes):
            forbidden()

    if method == 'GET' and p == '/api/auth/sso/providers':
        return 200, sso_providers()
    if method == 'GET' and p == '/api/health':
        return 200, dict(status='UP')
    if method == 'GET' and p == '/api/auth/csrf':
        if session is None:
            sid = secrets.token_hex(32)
            session = dict(csrf=secrets.token_hex(32), expires=timestamp + SESSION_TTL)
            state['sessions'][sid] = session
            set_cookie(sid)
        return 200, dict(token=session['csrf'], headerName='X-CSRF-TOKEN')
    if method not in {'GET', 'HEAD', 'OPTIONS'} and (not session or not hmac.compare_digest(handler.headers.get('X-CSRF-TOKEN') or '', session['csrf'])):
        fail(403, 'FORBIDDEN', '没有权限，或页面凭据已过期，请刷新重试')
    if method == 'POST' and p == '/api/auth/login':
        if not text(body.get('username'), 64) or not text(body.get('password'), 128):
            invalid()
        key = hashlib.sha256(f"{handler.client_address[0]}:{body['username']}".lower().encode()).hexdigest()
        for k in list(state['attempts']):
            if state['attempts'][k]['start'] <= timestamp - 600000:
                del state['attempts'][k]
        if key not in state['attempts'] and len(state['attempts']) >= 10000:
            fail(429, 'LOGIN_LIMIT', '登录请求繁忙，请稍后重试')
        attempt = state['attempts'].setdefault(key, dict(count=0, start=timestamp))
        if attempt['count'] >= 5:
            fail(429, 'LOGIN_LIMIT', '尝试次数过多，请十分钟后再试')
        attempt['count'] += 1
        user = next((u for u in state['users'] if u['username'] == body['username'] and u['enabled']), None)
        valid = matches(body['password'], user['password'] if user else DUMMY_HASH)
        if not valid or not user:
            fail(401, 'INVALID_CREDENTIALS', '账号或密码不正确')
        del state['attempts'][key]
        state['sessions'].pop(sid, None)
        sid = secrets.token_hex(32)
        state['sessions'][sid] = dict(userId=user['id'], authVersion=user['authVersion'], csrf=secrets.token_hex(32), expires=timestamp + SESSION_TTL)
        set_cookie(sid)
        actor = actor_for(state, user['id'])
        audit('auth:login', actor['username'])
        return 200, dict(user=actor)
    if actor is None:
        fail(401, 'UNAUTHENTICATED', '请先登录或重新登录')
    uid = int(actor['id'])
    extension = pc_dispatch(state, handler, parsed, body, actor, uid, audit, grant_roles, invalidate)
    if extension is not None:
        return extension
    if method == 'POST' and p == '/api/auth/logout':
        audit('auth:logout', actor['username'])
        invalidate()
        return 204, None
    if method == 'GET' and p == '/api/auth/me':
        return 200, dict(user=actor)
    if method == 'GET' and p == '/api/me/menus':
        return 200, pc_menus(state, actor)
    if method == 'GET' and p == '/api/me/notifications':
        return 200, my_notifications(actor)
    if method == 'POST' and p == '/api/me/copilot/chat':
        answer = copilot_chat(state, uid, body)
        if answer is None:
            missing()
        if answer == 'validation':
            invalid()
        return 200, answer
    if p == '/api/me/settings':
        if method == 'GET':
            return 200, state['settings'].get(str(uid), DEFAULT_SETTINGS)
        if method == 'PUT':
            if body.get('theme') not in ['light', 'dark'] or not isinstance(body.get('accent'), str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', body['accent']) or body.get('layout') not in ['vertical', 'horizontal'] or type(body.get('tags')) is not bool or type(body.get('dense')) is not bool:
                invalid()
            state['settings'][str(uid)] = {k: body[k] for k in DEFAULT_SETTINGS}
            return 200, state['settings'][str(uid)]
    if p == '/api/me/ai-profiles':
        if method == 'GET':
            require_permission('ai:read')
            return 200, ai_profiles_view(state, uid)
        if method == 'POST':
            require_permission('ai:write')
            payload = validate_ai_profile_input(body)
            profiles = state['aiProfiles'].setdefault(uid, [])
            created = dict(id=state['next']['aiProfiles'], **payload, updatedAt=now())
            state['next']['aiProfiles'] += 1
            if created['isDefault']:
                for item in profiles:
                    item['isDefault'] = False
            profiles.append(created)
            if state['aiActive'].get(uid) is None and created['enabled']:
                state['aiActive'][uid] = created['id']
            audit('ai:create', created['id'])
            return 201, public_ai_profile(created)
    if method == 'PUT' and p == '/api/me/ai-profiles/active':
        require_permission('ai:write')
        active_id = body.get('activeProfileId')
        if active_id is not None:
            if type(active_id) is not int or active_id < 1:
                invalid()
            profile = next((item for item in state['aiProfiles'].get(uid, []) if item['id'] == active_id), None)
            if profile is None:
                missing()
            if not profile['enabled']:
                invalid('只能激活已启用的配置')
        state['aiActive'][uid] = active_id
        audit('ai:activate', active_id if active_id is not None else '')
        return 200, ai_profiles_view(state, uid)
    if method == 'POST' and p == '/api/me/ai-profiles/test-connection':
        require_permission('ai:write')
        base_url = body.get('baseUrl') if isinstance(body.get('baseUrl'), str) else ''
        api_key = body.get('apiKey') if isinstance(body.get('apiKey'), str) else ''
        profile_id = body.get('profileId')
        if not api_key.strip() and profile_id is not None:
            if type(profile_id) is not int or profile_id < 1:
                invalid()
            profile = next((item for item in state['aiProfiles'].get(uid, []) if item['id'] == profile_id), None)
            if profile is None:
                missing()
            api_key = profile.get('apiKey') or ''
        return 200, test_ai_connection(base_url, api_key)
    if method == 'POST' and p == '/api/me/ai-profiles/probe-models':
        require_permission('ai:write')
        api_key = body.get('apiKey') if isinstance(body.get('apiKey'), str) else ''
        profile_id = body.get('profileId')
        if not api_key.strip() and profile_id is not None:
            if type(profile_id) is not int or profile_id < 1:
                invalid()
            profile = next((item for item in state['aiProfiles'].get(uid, []) if item['id'] == profile_id), None)
            if profile is None:
                missing()
            api_key = profile.get('apiKey') or ''
        return 200, probe_ai_models(body.get('baseUrl') if isinstance(body.get('baseUrl'), str) else '', api_key)
    if method == 'POST' and p == '/api/me/ai-chat':
        require_permission('ai:read')
        result = ai_chat(state, uid, body)
        audit('ai:chat', result['profileId'])
        return 200, result
    if method == 'POST' and p == '/api/me/ai-chat/stream':
        require_permission('ai:read')
        planned = plan_ai_chat(state, uid, body)
        audit('ai:chat', planned['profileId'])

        def stream(write_event):
            ai_chat_stream(planned, write_event)

        return 200, stream
    ai_match = re.fullmatch(r'/api/me/ai-profiles/(\d+)(?:/(test))?', p)
    if ai_match:
        profile_id = int(ai_match.group(1))
        profile = next((item for item in state['aiProfiles'].get(uid, []) if item['id'] == profile_id), None)
        if profile is None:
            missing()
        if ai_match.group(2) == 'test' and method == 'POST':
            require_permission('ai:write')
            return 200, test_ai_profile(profile)
        if method == 'PUT':
            require_permission('ai:write')
            payload = validate_ai_profile_input(body, profile)
            profile.update(payload, updatedAt=now())
            if profile['isDefault']:
                for item in state['aiProfiles'].get(uid, []):
                    if item['id'] != profile['id']:
                        item['isDefault'] = False
            if state['aiActive'].get(uid) == profile['id'] and not profile['enabled']:
                state['aiActive'][uid] = None
            audit('ai:update', profile['id'])
            return 200, public_ai_profile(profile)
        if method == 'DELETE':
            require_permission('ai:write')
            state['aiProfiles'][uid] = [item for item in state['aiProfiles'].get(uid, []) if item['id'] != profile_id]
            if state['aiActive'].get(uid) == profile_id:
                state['aiActive'][uid] = None
            audit('ai:delete', profile_id)
            return 204, None
    qs = {k: (v[0] if v else '') for k, v in parse_qs(parsed.query, keep_blank_values=True).items()}
    ai_studio = dispatch_ai_studio(
        state, method, p, body, qs, uid=uid, require_permission=require_permission, text=text, now=now, audit=audit,
    )
    if ai_studio is not None:
        return ai_studio

    if method == 'PUT' and p == '/api/me/profile':
        if not text(body.get('displayName'), 80) or not email(body.get('email')):
            invalid()
        user = next(u for u in state['users'] if u['id'] == uid)
        user.update(displayName=body['displayName'], email=body['email'])
        audit('profile:update', uid)
        return 204, None
    if method == 'PUT' and p == '/api/me/password':
        if not text(body.get('currentPassword'), 128) or not text(body.get('newPassword'), 128):
            invalid()
        user = next(u for u in state['users'] if u['id'] == uid)
        if len(body['currentPassword'].encode()) > 72 or not matches(body['currentPassword'], user['password']):
            invalid('当前密码不正确')
        user['password'] = password_hash(body['newPassword'])
        user['authVersion'] += 1
        audit('profile:password', uid)
        invalidate()
        return 204, None
    if method == 'GET' and p == '/api/admin/dashboard':
        require_permission('dashboard:read')
        return 200, dict(users=len(state['users']), enabledUsers=sum(u['enabled'] for u in state['users']), roles=len(state['roles']), menus=len(state['menus']))
    if method == 'GET' and p == '/api/admin/plugins':
        require_permission('menus:read')
        return 200, admin_plugins()
    if method == 'GET' and p == '/api/admin/webhooks':
        require_permission('audit:read')
        return 200, admin_webhooks()
    if method == 'GET' and p == '/api/admin/message-channels':
        require_permission('menus:read')
        return 200, admin_message_channels()
    if method == 'GET' and p == '/api/admin/observability/health':
        require_permission('audit:read')
        return 200, dict(
            status='UP',
            database=dict(ok=True, mode='sqlite'),
            sessionStore=dict(mode='sqlite', listable=True),
            rateLimit=dict(activeKeys=len(state['attempts']), maxKeys=10000),
        )
    if method == 'GET' and p == '/api/admin/sessions':
        require_permission('sessions:read')
        items = []
        for session_id, session_row in state['sessions'].items():
            if not session_row.get('userId'):
                continue
            user = next((u for u in state['users'] if u['id'] == session_row['userId']), None)
            items.append(dict(
                id=_session_handle(session_id),
                userId=session_row['userId'],
                username=(user or {}).get('username', ''),
                displayName=(user or {}).get('displayName', ''),
                expiresAt=datetime.fromtimestamp(session_row['expires'] / 1000, tz=timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%f')[:-3] + 'Z',
                current=session_id == sid,
            ))
        return 200, dict(items=items)
    if method == 'DELETE' and p.startswith('/api/admin/sessions/'):
        require_permission('sessions:write')
        handle = unquote(p[len('/api/admin/sessions/'):])
        matched = next((k for k, v in state['sessions'].items() if v.get('userId') and _session_handle(k) == handle), None)
        if not handle or not matched:
            missing()
        if matched == sid:
            fail(409, 'CURRENT_SESSION', '不能强制下线当前会话')
        del state['sessions'][matched]
        audit('sessions:revoke', handle)
        return 204, None
    if method == 'GET' and p == '/api/admin/audit':
        require_permission('audit:read')
        qs = parse_qs(parsed.query, keep_blank_values=True)
        actor_q = (qs.get('actor', [''])[0] or '').strip().lower()
        action_q = (qs.get('action', [''])[0] or '').strip().lower()
        from_q = qs.get('from', [None])[0]
        to_q = qs.get('to', [None])[0]
        page_raw = qs.get('page', [None])[0]
        size = min(100, max(1, int(qs.get('size', ['20'])[0] or 20)))
        rows = list(reversed(state['audit']))
        if actor_q:
            rows = [r for r in rows if actor_q in r['actor'].lower()]
        if action_q:
            rows = [r for r in rows if action_q in r['action'].lower()]
        if from_q:
            rows = [r for r in rows if r['createdAt'] >= from_q]
        if to_q:
            rows = [r for r in rows if r['createdAt'] <= to_q]
        if not page_raw:
            return 200, rows[:30]
        page = max(1, int(page_raw))
        total = len(rows)
        start = (page - 1) * size
        return 200, dict(items=rows[start:start + size], total=total, page=page, size=size)
    if method == 'GET' and p == '/api/admin/role-options':
        require_permission('users:read')
        return 200, [dict(code=r['code'], name=r['name']) for r in state['roles'] if role_enabled(r)]
    if method == 'GET' and p in {'/api/admin/permissions', '/api/admin/permission-options'}:
        require_permission(*(['roles:read', 'menus:read'] if p.endswith('permission-options') else ['roles:read']))
        return 200, PERMISSIONS
    match = re.fullmatch(r'/api/admin/(users|roles|menus)(?:/(\d+))?', p)
    if not match:
        missing()
    collection, raw_id = match.groups()
    row_id = int(raw_id) if raw_id else None
    if (method in {'GET', 'POST'} and row_id is not None) or (method in {'PUT', 'DELETE'} and row_id is None) or method not in {'GET', 'POST', 'PUT', 'DELETE'}:
        missing()
    require_permission(collection + ':' + ('read' if method == 'GET' else 'delete' if method == 'DELETE' else 'write'))
    rows = state[collection]
    existing = next((r for r in rows if r['id'] == row_id), None)
    if method == 'GET':
        if collection == 'users':
            query = parse_qs(parsed.query, keep_blank_values=True)
            q, enabled = query.get('q', [''])[0], query.get('enabled', [None])[0]
            try:
                page, size = int(query.get('page', ['1'])[0]), int(query.get('size', ['10'])[0])
            except ValueError:
                invalid('分页参数无效')
            phone = query.get('phone', [''])[0]
            dept = query.get('deptId', [None])[0]
            if len(q) > 80 or not 1 <= page <= 100000 or not 1 <= size <= 100 or enabled not in {None, 'true', 'false'} or len(phone) > 32 or (dept is not None and (not dept.isdigit() or int(dept) < 1)):
                invalid('分页参数无效')
            dept_id = int(dept) if dept is not None else None
            filtered = [u for u in rows if phone in u.get('phone', '') and (dept_id is None or u.get('deptId') == dept_id) and (q.lower() in u['username'].lower() or q.lower() in u['displayName'].lower()) and (enabled is None or u['enabled'] == (enabled == 'true'))]
            items = [{**{k: v for k, v in u.items() if k not in {'password', 'authVersion'}}, 'roles': sorted(u['roles'])} for u in filtered[(page - 1) * size:page * size]]
            return 200, dict(items=items, total=len(filtered), page=page, size=size)
        return 200, sorted(rows, key=lambda r: (r['sortOrder'], r['id'])) if collection == 'menus' else [{**r, 'permissions': sorted(r['permissions'])} for r in rows]
    if method == 'DELETE':
        if collection == 'users' and (row_id == uid or (existing and 'admin' in existing['roles'])):
            fail(409, 'PROTECTED_ADMIN', '不能删除当前账号或超级管理员')
        if existing is None:
            missing()
        if collection == 'roles' and (existing['builtIn'] or any(existing['code'] in u['roles'] for u in state['users'])):
            fail(409, 'ROLE_IN_USE', '内置角色或已分配的角色不能删除')
        if collection == 'menus' and any(m['parentId'] == row_id for m in rows):
            fail(409, 'MENU_HAS_CHILDREN', '请先删除子菜单')
        rows.remove(existing)
        if collection == 'users':
            state['settings'].pop(str(row_id), None)
            state['aiProfiles'].pop(row_id, None)
            state['aiActive'].pop(row_id, None)
        audit(collection + ':delete', row_id)
        return 204, None
    if row_id is not None and existing is None:
        missing()
    if collection == 'users':
        validate_user(body)
        roles = grant_roles(body['roles'])
        if any(u['id'] != row_id and u['username'] == body['username'] for u in rows):
            conflict()
        if existing and 'admin' in existing['roles'] and ('admin' not in actor['roles'] or not body['enabled'] or 'admin' not in roles):
            fail(409, 'PROTECTED_ADMIN', '不能停用超级管理员或移除其管理员角色')
        if row_id == uid and not body['enabled']:
            invalid('不能停用当前登录账号')
        new_password = isinstance(body.get('password'), str) and bool(body['password'].strip())
        password = password_hash(body.get('password')) if existing is None or new_password else existing['password']
        auth_version = existing['authVersion'] if existing else 1
        if existing and (new_password or existing['enabled'] != body['enabled'] or sorted(existing['roles']) != sorted(roles)):
            auth_version += 1
        value = dict(id=row_id or state['next']['users'], username=body['username'], displayName=body['displayName'], email=body['email'], enabled=body['enabled'], roles=roles, password=password, authVersion=auth_version, createdAt=existing['createdAt'] if existing else now(), **pc_user_fields(state, body, existing))
    elif collection == 'roles':
        validate_role(body)
        grant_permissions(body['permissions'])
        if body['code'] == 'admin' or (existing and existing['builtIn']):
            fail(409, 'PROTECTED_ROLE', '内置管理员角色不能修改或重复创建')
        if any(r['id'] != row_id and r['code'] == body['code'] for r in rows):
            conflict()
        value = dict(id=row_id or state['next']['roles'], code=body['code'], name=body['name'], builtIn=False, permissions=list(dict.fromkeys(body['permissions'])), **pc_role_fields(state, actor, body, existing))
        if existing and existing['code'] != value['code']:
            for u in state['users']:
                u['roles'] = [value['code'] if r == existing['code'] else r for r in u['roles']]
    else:
        validate_menu(body)
        permission = body.get('permission') if (body.get('permission') or '').strip() else None
        if permission:
            grant_permissions([permission])
        if any(m['id'] != row_id and m['path'] == body['path'] for m in rows):
            conflict()
        seen, parent = set(), body.get('parentId')
        while parent is not None:
            if parent == row_id or parent in seen:
                invalid('菜单层级不能形成循环')
            seen.add(parent)
            ancestor = next((m for m in rows if m['id'] == parent), None)
            if ancestor is None:
                invalid('父菜单不存在')
            parent = ancestor['parentId']
        value = dict(id=row_id or state['next']['menus'], parentId=body.get('parentId'), path=body['path'], title=body['title'], icon=body['icon'], permission=permission, sortOrder=body['sortOrder'], visible=body['visible'], **pc_menu_fields(state, actor, body, existing))
    if existing:
        rows[rows.index(existing)] = value
    else:
        state['next'][collection] += 1
        rows.append(value)
        if collection == 'menus':
            for role in state['roles']:
                if role['builtIn']:
                    role.setdefault('menuIds', []).append(value['id'])
    audit(collection + ':' + (('update' if existing else 'create') if collection == 'users' else 'save'), value['id'])
    return (204, None) if existing else (201, dict(id=value['id']))


