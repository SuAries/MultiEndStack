"""Domain validation and business helpers."""
import ipaddress
import json
import os
import re
import socket
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit

from apps.adminapi.runtime.config import AI_ENVIRONMENTS, CODES, ICONS, PAGES, PERMISSIONS
from apps.adminapi.runtime.errors import conflict, email, forbidden, invalid, missing, now, text, username_ok
from apps.adminapi.runtime.security import password_hash

def role_enabled(role):
    if role.get('createdAt'):
        return role.get('enabled', True) is not False
    return True


def role_permissions(_state, role):
    return role['permissions']


def actor_for(state, uid):
    user = next((u for u in state['users'] if u['id'] == uid and u['enabled']), None)
    if not user:
        return None
    roles = sorted(code for code in user['roles'] if any(r['code'] == code and role_enabled(r) for r in state['roles']))
    permissions = sorted({p for r in state['roles'] if r['code'] in roles and role_enabled(r) for p in role_permissions(state, r)})
    return dict(id=str(user['id']), username=user['username'], displayName=user['displayName'], email=user['email'], phone=user.get('phone', ''), gender=user.get('gender', 'unknown') or 'unknown', deptId=user.get('deptId'), remark=user.get('remark', ''), avatar=user.get('avatar', ''), roles=roles, permissions=permissions)


def validate_user(b):
    roles, password = b.get('roles'), b.get('password')
    if not username_ok(b.get('username')) or not text(b.get('displayName'), 80) or not email(b.get('email')) or type(b.get('enabled')) is not bool or not isinstance(roles, list) or not 1 <= len(roles) <= 20 or not all(text(r, 64) for r in roles) or (password is not None and (not isinstance(password, str) or len(password) > 128)):
        invalid()


def validate_role(b):
    permissions = b.get('permissions')
    if not text(b.get('code'), 64, r'[a-z][a-z0-9_-]{1,63}') or not text(b.get('name'), 80) or not isinstance(permissions, list) or len(permissions) > 100 or not all(text(p, 64) for p in permissions):
        invalid()


def validate_menu(b):
    parent, permission, sort = b.get('parentId'), b.get('permission'), b.get('sortOrder')
    if not text(b.get('path'), 100, r'/(?:[a-zA-Z0-9_-]+/?)*') or not text(b.get('title'), 80) or not text(b.get('icon'), 40) or (permission is not None and (not isinstance(permission, str) or len(permission) > 64)) or type(sort) is not int or not 0 <= sort <= 10000 or type(b.get('visible')) is not bool or not text(b.get('pageKey'), 30) or (parent is not None and (type(parent) is not int or parent < 1 or parent > 9007199254740991)):
        invalid()
    if b['pageKey'] not in PAGES or b['icon'] not in ICONS:
        invalid('未知页面组件或图标')
    if b['path'] in {'/', '/login', '/403', '/404', '/profile'} or b['path'].startswith('/api'):
        invalid('该路由是系统保留路径')


def optional_text(body, key, maximum, fallback=''):
    if key not in body:
        return fallback
    value = body[key]
    if not isinstance(value, str) or len(value) > maximum:
        invalid()
    return value


def pc_user_fields(state, body, old=None):
    old = old or {}
    phone = optional_text(body, 'phone', 32, old.get('phone', ''))
    gender = body.get('gender', old.get('gender', 'unknown'))
    dept_id = old.get('deptId') if 'deptId' not in body else body.get('deptId')
    remark = optional_text(body, 'remark', 500, old.get('remark', ''))
    avatar = optional_text(body, 'avatar', 40, old.get('avatar', 'avatar-1')) or 'avatar-1'
    if not re.fullmatch(r'^[0-9+(). -]*$', phone) or gender not in {'unknown', 'male', 'female'}:
        invalid()
    if dept_id is not None and (type(dept_id) is not int or dept_id < 1 or not any(d['id'] == dept_id for d in state.get('departments', []))):
        invalid()
    if not re.fullmatch(r'^avatar-(?:[1-9]|1[0-2])$', avatar):
        invalid()
    return dict(phone=phone, gender=gender, deptId=dept_id, remark=remark, avatar=avatar)


def pc_menus(state, actor):
    ids = {mid for r in state['roles'] if role_enabled(r) and r['code'] in actor['roles'] for mid in r.get('menuIds', [])}
    menus = []
    for menu in state['menus']:
        seen, current = set(), menu
        allowed = True
        while current:
            if current['id'] in seen or current['id'] not in ids:
                allowed = False
                break
            if current.get('permission') and current['permission'] not in actor['permissions']:
                allowed = False
                break
            if current.get('type') == 'button':
                auth_code = (current.get('meta') or {}).get('authCode')
                if auth_code and auth_code not in actor['permissions']:
                    allowed = False
                    break
            seen.add(current['id'])
            current = next((m for m in state['menus'] if m['id'] == current['parentId']), None)
        if allowed:
            menus.append(menu)
    return sorted(menus, key=lambda m: (m['sortOrder'], m['id']))


def grant_menu_ids(state, actor, values):
    if not isinstance(values, list) or len(values) > 1000:
        invalid()
    allowed = {m['id'] for m in pc_menus(state, actor)}
    result = []
    for mid in values:
        if type(mid) is not int or mid < 1:
            invalid()
        menu = next((m for m in state['menus'] if m['id'] == mid), None)
        if menu is None:
            invalid('菜单不存在')
        if mid not in allowed:
            forbidden()
        permissions = []
        if menu.get('permission'):
            permissions.append(menu['permission'])
        if menu.get('type') == 'button':
            auth_code = (menu.get('meta') or {}).get('authCode')
            if auth_code:
                permissions.append(auth_code)
        if any(p not in actor['permissions'] for p in permissions):
            forbidden()
        result.append(mid)
    return sorted(set(result))


def pc_role_fields(state, actor, body, old=None):
    previous = old or {}
    enabled = previous.get('enabled', True) if 'enabled' not in body else body['enabled']
    if type(enabled) is not bool:
        invalid()
    remark = optional_text(body, 'remark', 500, previous.get('remark', ''))
    created = previous.get('createdAt') or now()
    if previous.get('menuIds'):
        defaults = previous['menuIds']
    else:
        permissions = body.get('permissions', previous.get('permissions', []))
        defaults = [m['id'] for m in state['menus'] if not m.get('permission') or m['permission'] in permissions]
    menu_ids = grant_menu_ids(state, actor, body['menuIds'] if 'menuIds' in body else defaults)
    return dict(enabled=enabled, remark=remark, createdAt=created, menuIds=menu_ids)


def safe_internal_path(value):
    return isinstance(value, str) and re.fullmatch(r'/(?:[a-zA-Z0-9_-]+/?)*', value) and not value.startswith('/api') and value not in {'/', '/login', '/403', '/404'}


def trusted_external(value):
    if not isinstance(value, str) or len(value) > 1000 or re.search(r'[\x00-\x20\\]', value):
        invalid('外部地址无效')
    parsed = urlsplit(value)
    if parsed.scheme not in {'https', 'http'} or parsed.username or parsed.password or parsed.path.startswith('/api'):
        invalid('外部地址无效')
    loopback = parsed.hostname in {'localhost', '127.0.0.1', '[::1]'}
    origins = [part.strip() for part in os.environ.get('MULTIENDSTACK_TRUSTED_EXTERNAL_ORIGINS', '').split(',') if part.strip()]
    origin = f'{parsed.scheme}://{parsed.netloc}'
    if not loopback and (parsed.scheme != 'https' or origin not in origins):
        invalid('外部地址不在可信来源白名单')
    return value


def pc_menu_fields(state, actor, body, old=None):
    menu_type = (old or {}).get('type', 'page') if 'type' not in body else body['type']
    if menu_type not in {'directory', 'page', 'iframe', 'external', 'button'}:
        invalid('菜单类型无效')
    raw = (old or {}).get('meta', {}) if 'meta' not in body else body.get('meta') or {}
    if not isinstance(raw, dict):
        invalid()
    meta = {}
    for key in ['keepAlive', 'hiddenTag', 'fixedTag', 'showParent', 'frameLoading']:
        if key in raw:
            if type(raw[key]) is not bool:
                invalid()
            meta[key] = raw[key]
    limits = {'externalUrl': 1000}
    for key in ['routeName', 'redirect', 'externalUrl', 'activePath', 'extraIcon', 'enterTransition', 'leaveTransition', 'authCode']:
        if key in raw:
            if not isinstance(raw[key], str) or len(raw[key]) > limits.get(key, 100):
                invalid()
            meta[key] = raw[key]
    route_name = meta.get('routeName')
    if route_name and (not re.fullmatch(r'^[A-Za-z][A-Za-z0-9_-]{0,63}$', route_name) or route_name in {'login', 'profile', 'root', 'forbidden', 'not-found'} or any(m.get('meta', {}).get('routeName') == route_name and m['id'] != (old or {}).get('id') for m in state['menus'])):
        invalid('路由名称无效或重复')
    for key in ['redirect', 'activePath']:
        if meta.get(key):
            if not safe_internal_path(meta[key]):
                invalid('站内路径无效')
            destination = next((m for m in state['menus'] if m['path'] == meta[key]), None)
            if destination is None or destination.get('type') in {'button', 'directory'}:
                forbidden()
            if not any(m['id'] == destination['id'] for m in pc_menus(state, actor)):
                forbidden()
    auth_code = meta.get('authCode')
    if auth_code and (auth_code not in CODES or auth_code not in actor['permissions']):
        invalid() if auth_code not in CODES else forbidden()
    if menu_type == 'button' and not auth_code:
        invalid('按钮必须绑定已登记权限')
    if meta.get('externalUrl'):
        meta['externalUrl'] = trusted_external(meta['externalUrl'])
    if menu_type in {'iframe', 'external'} and not meta.get('externalUrl'):
        invalid('请配置可信外部地址')
    if menu_type not in {'iframe', 'external'}:
        meta.pop('externalUrl', None)
    if menu_type != 'button':
        meta.pop('authCode', None)
    page_key = body['pageKey'] if menu_type == 'page' else 'generic'
    return dict(type=menu_type, meta=meta, pageKey=page_key)


def ensure_seed_role_permissions(state):
    seeds = {
        'editor': ['dashboard:read', 'users:read', 'users:write'],
        'viewer': ['dashboard:read', 'users:read'],
    }
    for code, permissions in seeds.items():
        role = next((item for item in state['roles'] if item['code'] == code), None)
        if not role:
            continue
        role['permissions'] = list(dict.fromkeys([*(role.get('permissions') or []), *permissions]))


def ensure_ai_support(state):
    state.setdefault('aiProfiles', {})
    state.setdefault('aiActive', {})
    state['next'].setdefault('aiProfiles', max([1] + [item['id'] + 1 for lst in state['aiProfiles'].values() for item in lst]))
    admin = next((r for r in state['roles'] if r['code'] == 'admin'), None)
    if admin:
        for code in ('ai:read', 'ai:write'):
            if code not in admin['permissions']:
                admin['permissions'].append(code)
    if not any(m['path'] == '/ai/settings' for m in state['menus']):
        menu_id = state['next']['menus']
        state['next']['menus'] += 1
        menu = dict(id=menu_id, parentId=None, path='/ai/settings', title='AI 接口设置', icon='settings',
                    permission='ai:read', sortOrder=55, visible=True, pageKey='ai-settings', type='page', meta={})
        state['menus'].append(menu)
        if admin:
            menu_ids = set(admin.get('menuIds', []))
            menu_ids.add(menu_id)
            admin['menuIds'] = sorted(menu_ids)
    if not any(m['path'] == '/ai/chat' for m in state['menus']):
        menu_id = state['next']['menus']
        state['next']['menus'] += 1
        menu = dict(id=menu_id, parentId=None, path='/ai/chat', title='AI 对话', icon='chat',
                    permission='ai:read', sortOrder=54, visible=True, pageKey='ai-chat', type='page',
                    meta=dict(keepAlive=True))
        state['menus'].append(menu)
        if admin:
            menu_ids = set(admin.get('menuIds', []))
            menu_ids.add(menu_id)
            admin['menuIds'] = sorted(menu_ids)
    else:
        chat = next((m for m in state['menus'] if m['path'] == '/ai/chat'), None)
        if chat is not None:
            meta = chat.get('meta') if isinstance(chat.get('meta'), dict) else {}
            if 'keepAlive' not in meta:
                chat['meta'] = {**meta, 'keepAlive': True}


def normalize_ai_base_url(value):
    return str(value or '').strip().rstrip('/')


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, 'Redirects are not allowed', headers, fp)


_AI_OPENER = urllib.request.build_opener(_NoRedirectHandler())


def _is_private_ip(value):
    try:
        addr = ipaddress.ip_address(value)
    except ValueError:
        return False
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    return (addr.is_private or addr.is_loopback or addr.is_link_local
            or addr.is_multicast or addr.is_reserved or addr.is_unspecified)


def assert_safe_ai_url(base_url):
    parsed = urlsplit(base_url)
    if parsed.scheme not in {'http', 'https'} or not parsed.hostname or parsed.username or parsed.password:
        invalid('Base URL 无效')
    if os.environ.get('MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS') == 'true':
        return base_url
    host = parsed.hostname.lower().strip('[]')
    if host == 'localhost' or host.endswith('.local') or host.endswith('.internal') or _is_private_ip(host):
        invalid('禁止访问内网或本机 AI 地址（如需访问本地模型请设置 MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS=true）')
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == 'https' else 80), type=socket.SOCK_STREAM)
    except OSError:
        invalid(f'无法解析目标主机：{host}')
    for info in infos:
        ip = info[4][0].split('%')[0]
        if _is_private_ip(ip):
            invalid('目标地址解析为内网或保留 IP，已拦截')
    return base_url


def public_ai_profile(profile):
    payload = {k: v for k, v in profile.items() if k != 'apiKey'}
    api_key = profile.get('apiKey') or ''
    payload['hasApiKey'] = bool(str(api_key).strip())
    return payload


def ai_profiles_view(state, user_id):
    profiles = [public_ai_profile(item) for item in state['aiProfiles'].get(user_id, [])]
    active_id = state['aiActive'].get(user_id)
    if active_id is not None and not any(item['id'] == active_id for item in profiles):
        active_id = None
        state['aiActive'][user_id] = None
    if active_id is None:
        first = next((item for item in profiles if item['enabled']), None)
        if first:
            active_id = first['id']
            state['aiActive'][user_id] = active_id
    return dict(profiles=profiles, activeProfileId=active_id)


def validate_ai_profile_input(body, existing=None):
    existing = existing or {}
    if not text(body.get('name'), 80) or not text(body.get('providerId'), 40) or not text(body.get('baseUrl'), 500) or not text(body.get('model'), 120):
        invalid()
    system_prompt = body.get('systemPrompt')
    if system_prompt is not None and (not isinstance(system_prompt, str) or len(system_prompt) > 4000):
        invalid()
    note = body.get('note')
    if note is not None and (not isinstance(note, str) or len(note) > 500):
        invalid()
    if body.get('environmentTag') not in AI_ENVIRONMENTS or type(body.get('enabled')) is not bool or type(body.get('isDefault')) is not bool:
        invalid()
    base_url = normalize_ai_base_url(body['baseUrl'])
    parsed = urlsplit(base_url)
    if parsed.scheme not in {'http', 'https'} or not parsed.hostname:
        invalid('Base URL 无效')
    assert_safe_ai_url(base_url)
    api_key = existing.get('apiKey') or ''
    if body.get('clearApiKey') is True:
        api_key = ''
    elif isinstance(body.get('apiKey'), str) and body['apiKey'].strip():
        if len(body['apiKey']) > 500:
            invalid()
        api_key = body['apiKey'].strip()
    return dict(name=body['name'].strip(), providerId=body['providerId'].strip(), baseUrl=base_url, apiKey=api_key,
                model=body['model'].strip(), systemPrompt=system_prompt if isinstance(system_prompt, str) else '',
                environmentTag=body['environmentTag'], enabled=body['enabled'], isDefault=body['isDefault'],
                note=note.strip() if isinstance(note, str) else '')


def test_ai_connection(base_url, api_key):
    key = (api_key or '').strip()
    if not key:
        return dict(ok=False, latencyMs=0, message='尚未填写 API Key')
    normalized = normalize_ai_base_url(base_url)
    if not normalized:
        return dict(ok=False, latencyMs=0, message='Base URL 不能为空')
    started = time.monotonic()
    try:
        assert_safe_ai_url(normalized)
        request = urllib.request.Request(f'{normalized}/models', headers={'Authorization': f'Bearer {key}'})
        with _AI_OPENER.open(request, timeout=20) as response:
            latency_ms = int((time.monotonic() - started) * 1000)
            if 200 <= response.status < 300:
                return dict(ok=True, latencyMs=latency_ms, message='连接成功')
            return dict(ok=False, latencyMs=latency_ms, message=f'服务返回 HTTP {response.status}')
    except urllib.error.HTTPError as error:
        return dict(ok=False, latencyMs=int((time.monotonic() - started) * 1000), message=f'服务返回 HTTP {error.code}')
    except Exception as error:
        return dict(ok=False, latencyMs=int((time.monotonic() - started) * 1000), message=f'连接失败：{error}')


def test_ai_profile(profile):
    api_key = (profile.get('apiKey') or '').strip()
    if not api_key:
        return dict(ok=False, latencyMs=0, message='尚未保存 API Key')
    return test_ai_connection(profile['baseUrl'], api_key)


def probe_ai_models(base_url, api_key):
    key = (api_key or '').strip()
    normalized = normalize_ai_base_url(base_url)
    if not normalized:
        invalid('Base URL 不能为空')
    if not key:
        invalid('请先填写 API Key（编辑已保存配置时可留空以使用已存密钥）')
    assert_safe_ai_url(normalized)
    try:
        request = urllib.request.Request(f'{normalized}/models', headers={'Authorization': f'Bearer {key}'})
        with _AI_OPENER.open(request, timeout=20) as response:
            if not (200 <= response.status < 300):
                invalid(f'拉取模型失败：HTTP {response.status}')
            payload = json.loads(response.read().decode('utf-8') or '{}')
    except urllib.error.HTTPError as error:
        invalid(f'拉取模型失败：HTTP {error.code}')
    except Exception as error:
        invalid(f'拉取模型失败：{error}')
    items = []
    for entry in payload.get('data') or []:
        model_id = str((entry or {}).get('id') or '').strip()
        if model_id and model_id not in items:
            items.append(model_id)
    items.sort(key=str.casefold)
    return dict(
        items=items,
        message=f'已拉取 {len(items)} 个模型' if items else '服务未返回可用模型，请手动填写模型名',
    )


def _extract_chat_reply(result):
    choices = result.get('choices') or []
    first = choices[0] if choices else {}
    message_obj = first.get('message') if isinstance(first, dict) else {}
    if isinstance(message_obj, dict) and message_obj.get('content') is not None:
        return str(message_obj.get('content')).strip()
    if isinstance(first, dict) and first.get('text') is not None:
        return str(first.get('text')).strip()
    return ''


def _extract_stream_delta(parsed):
    choices = parsed.get('choices') or []
    first = choices[0] if choices else {}
    if not isinstance(first, dict):
        return ''
    delta = first.get('delta') if isinstance(first.get('delta'), dict) else {}
    if delta.get('content') is not None:
        return str(delta.get('content'))
    message_obj = first.get('message') if isinstance(first.get('message'), dict) else {}
    if message_obj.get('content') is not None:
        return str(message_obj.get('content'))
    if first.get('text') is not None:
        return str(first.get('text'))
    return ''


def plan_ai_chat(state, user_id, body):
    message = body.get('message') if isinstance(body.get('message'), str) else ''
    message = message.strip()
    if not message or len(message) > 8000:
        invalid('请输入有效消息')
    view = ai_profiles_view(state, user_id)
    profile_id = body.get('profileId')
    if profile_id is None:
        profile_id = view.get('activeProfileId')
    if profile_id is not None and (type(profile_id) is not int or profile_id < 1):
        invalid()
    profiles = state['aiProfiles'].get(user_id, [])
    profile = next((item for item in profiles if item['id'] == profile_id), None)
    if profile is None:
        profile = next((item for item in profiles if item['enabled'] and item['isDefault']), None)
    if profile is None:
        profile = next((item for item in profiles if item['enabled']), None)
    if profile is None:
        invalid('请先在 AI 接口设置中配置并启用至少一个模型')
    if not profile['enabled']:
        invalid('当前配置已停用，请先启用或更换配置')
    api_key = (profile.get('apiKey') or '').strip()
    if not api_key:
        invalid('当前配置尚未保存 API Key，请先到 AI 接口设置填写')
    model = str(profile.get('model') or '').strip()
    if not model:
        invalid('当前配置缺少模型名称')
    messages = []
    system_prompt = str(profile.get('systemPrompt') or '').strip()
    if system_prompt:
        messages.append(dict(role='system', content=system_prompt))
    history = body.get('history') if isinstance(body.get('history'), list) else []
    for turn in history[-20:]:
        if not isinstance(turn, dict):
            continue
        role = str(turn.get('role') or '').strip()
        content = str(turn.get('content') or '').strip()
        if role not in ('user', 'assistant') or not content or len(content) > 8000:
            continue
        messages.append(dict(role=role, content=content))
    messages.append(dict(role='user', content=message))
    return dict(
        profile=profile,
        profileId=profile['id'],
        model=model,
        apiKey=api_key,
        messages=messages,
        baseUrl=normalize_ai_base_url(profile['baseUrl']),
    )


def _build_ai_chat_payload(planned, stream=False):
    payload = dict(model=planned['model'], messages=planned['messages'], temperature=0.7)
    if planned['model'] == 'LongCat-2.5' and planned['baseUrl'].lower() in (
        'https://api.longcat.chat/openai', 'https://api.longcat.chat/openai/v1',
    ):
        payload['thinking'] = {'type': 'disabled'}
    if stream:
        payload['stream'] = True
    return json.dumps(payload, ensure_ascii=False).encode('utf-8')


def ai_chat(state, user_id, body):
    planned = plan_ai_chat(state, user_id, body)
    assert_safe_ai_url(planned['baseUrl'])
    url = f"{planned['baseUrl']}/chat/completions"
    payload = _build_ai_chat_payload(planned)
    started = time.monotonic()
    try:
        request = urllib.request.Request(
            url,
            data=payload,
            headers={'Authorization': f"Bearer {planned['apiKey']}", 'Content-Type': 'application/json'},
            method='POST',
        )
        with _AI_OPENER.open(request, timeout=180) as response:
            if not (200 <= response.status < 300):
                invalid(f'模型调用失败：HTTP {response.status}')
            result = json.loads(response.read().decode('utf-8') or '{}')
    except urllib.error.HTTPError as error:
        invalid(f'模型调用失败：HTTP {error.code}')
    except Exception as error:
        invalid(f'模型调用失败：{error}')
    latency_ms = max(1, int((time.monotonic() - started) * 1000))
    reply = _extract_chat_reply(result)
    if not reply:
        invalid('模型未返回有效内容')
    return dict(reply=reply, latencyMs=latency_ms, model=planned['model'], profileId=planned['profileId'])


def ai_chat_stream(planned, write_event):
    url = f"{planned['baseUrl']}/chat/completions"
    payload = _build_ai_chat_payload(planned, stream=True)
    started = time.monotonic()
    reply = ''
    try:
        assert_safe_ai_url(planned['baseUrl'])
        request = urllib.request.Request(
            url,
            data=payload,
            headers={
                'Authorization': f"Bearer {planned['apiKey']}",
                'Content-Type': 'application/json',
                'Accept': 'text/event-stream',
            },
            method='POST',
        )
        with _AI_OPENER.open(request, timeout=180) as response:
            if not (200 <= response.status < 300):
                write_event(dict(type='error', message=f'模型调用失败：HTTP {response.status}'))
                return None
            content_type = (response.headers.get('Content-Type') or '').lower()
            if 'application/json' in content_type and 'event-stream' not in content_type:
                result = json.loads(response.read().decode('utf-8') or '{}')
                reply = _extract_chat_reply(result)
                if not reply:
                    write_event(dict(type='error', message='模型未返回有效内容'))
                    return None
                write_event(dict(type='delta', text=reply))
            else:
                buffer = ''
                while True:
                    chunk = response.read(1024)
                    if not chunk:
                        break
                    buffer += chunk.decode('utf-8', errors='replace')
                    while True:
                        split_at = buffer.find('\n')
                        if split_at < 0:
                            break
                        line, buffer = buffer[:split_at], buffer[split_at + 1:]
                        line = line.rstrip('\r')
                        if not line.startswith('data:'):
                            continue
                        data = line[5:].strip()
                        if not data or data == '[DONE]':
                            continue
                        try:
                            parsed = json.loads(data)
                        except ValueError:
                            continue
                        delta = _extract_stream_delta(parsed)
                        if not delta:
                            continue
                        reply += delta
                        write_event(dict(type='delta', text=delta))
    except urllib.error.HTTPError as error:
        write_event(dict(type='error', message=f'模型调用失败：HTTP {error.code}'))
        return None
    except Exception as error:
        write_event(dict(type='error', message=f'模型调用失败：{error}'))
        return None
    if not reply.strip():
        write_event(dict(type='error', message='模型未返回有效内容'))
        return None
    latency_ms = max(1, int((time.monotonic() - started) * 1000))
    done = dict(
        type='done',
        reply=reply,
        latencyMs=latency_ms,
        model=planned['model'],
        profileId=planned['profileId'],
    )
    write_event(done)
    return done




def my_notifications(actor):
    if os.environ.get('MULTIENDSTACK_FEATURE_NOTIFICATIONS') != 'true':
        return dict(items=[])
    now_ms = int(time.time() * 1000)
    return dict(items=[
        dict(
            id=1,
            title='欢迎使用 MultiEndStack',
            body='系统通知已开启；可在个人中心查看账号安全提醒。',
            level='info',
            createdAt=time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(now_ms // 1000 - 7200)),
            read=False,
        ),
        dict(
            id=2,
            title='安全提醒',
            body='若密码长期未更新，请在「我的 → 账号安全」中修改。',
            level='warning',
            createdAt=time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(now_ms // 1000 - 86400)),
            read=True,
        ),
        dict(
            id=3,
            title=f"{actor['username']}，你的会话将在空闲两小时后过期",
            body='长时间离开请主动退出登录。',
            level='info',
            createdAt=time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(now_ms // 1000 - 1500)),
            read=False,
        ),
    ])


def ensure_observability_support(state):
    admin = next((role for role in state['roles'] if role['code'] == 'admin'), None)
    if admin:
        for code in ('sessions:read', 'sessions:write', 'audit:read'):
            if code not in admin['permissions']:
                admin['permissions'].append(code)
    if os.environ.get('MULTIENDSTACK_FEATURE_OBSERVABILITY') != 'true':
        return
    if any(menu['path'] == '/observability' for menu in state['menus']):
        return
    menu_id = state['next']['menus']
    state['next']['menus'] = menu_id + 1
    state['menus'].append(dict(
        id=menu_id, parentId=None, path='/observability', title='可观测中心', icon='monitor',
        permission='audit:read', sortOrder=48, visible=True, pageKey='observability', type='page', meta={},
    ))
    if admin is not None:
        admin['menuIds'] = sorted(set(admin.get('menuIds', []) + [menu_id]))


def ensure_micro_registry_support(state):
    if os.environ.get('MULTIENDSTACK_FEATURE_MICRO_REGISTRY') != 'true':
        return
    if any(menu['path'] == '/micro-registry' for menu in state['menus']):
        return
    admin = next((role for role in state['roles'] if role['code'] == 'admin'), None)
    menu_id = state['next']['menus']
    state['next']['menus'] = menu_id + 1
    state['menus'].append(dict(
        id=menu_id, parentId=None, path='/micro-registry', title='微应用注册表', icon='layers',
        permission='menus:read', sortOrder=46, visible=True, pageKey='micro-registry', type='page', meta={},
    ))
    if admin is not None:
        admin['menuIds'] = sorted(set(admin.get('menuIds', []) + [menu_id]))


def ensure_desktop_diag_support(state):
    if os.environ.get('MULTIENDSTACK_FEATURE_DESKTOP_DIAG') != 'true':
        return
    if any(menu['path'] == '/desktop-diag' for menu in state['menus']):
        return
    admin = next((role for role in state['roles'] if role['code'] == 'admin'), None)
    menu_id = state['next']['menus']
    state['next']['menus'] = menu_id + 1
    state['menus'].append(dict(
        id=menu_id, parentId=None, path='/desktop-diag', title='桌面自检', icon='monitor',
        permission='dashboard:read', sortOrder=47, visible=True, pageKey='desktop-diag', type='page', meta={},
    ))
    if admin is not None:
        admin['menuIds'] = sorted(set(admin.get('menuIds', []) + [menu_id]))
