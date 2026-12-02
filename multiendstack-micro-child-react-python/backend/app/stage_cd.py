"""Stage C/D contract helpers (default off)."""
import os
import time
from .service import ai_profiles_view


def plugins_enabled():
    return os.environ.get('MULTIENDSTACK_FEATURE_PLUGINS') == 'true'


def webhooks_enabled():
    return os.environ.get('MULTIENDSTACK_FEATURE_WEBHOOKS') == 'true'


def message_channel_enabled():
    return os.environ.get('MULTIENDSTACK_FEATURE_MESSAGE_CHANNEL') == 'true'


def sso_enabled():
    return os.environ.get('MULTIENDSTACK_FEATURE_SSO') == 'true'


def copilot_enabled():
    return os.environ.get('MULTIENDSTACK_FEATURE_COPILOT') == 'true'


def admin_plugins():
    if not plugins_enabled():
        return {'items': []}
    return {
        'items': [
            {'id': 'audit-bridge', 'name': '审计桥接插件', 'enabled': True, 'version': '0.1.0'},
            {'id': 'menu-sync', 'name': '菜单同步插件', 'enabled': False, 'version': '0.0.9'},
        ],
    }


def admin_webhooks():
    if not webhooks_enabled():
        return {'items': []}
    return {
        'items': [
            {'id': 'user-created', 'name': '用户创建通知', 'enabled': True, 'version': '1.0.0'},
            {'id': 'audit-export', 'name': '审计导出钩子', 'enabled': False, 'version': '0.2.0'},
        ],
    }


def admin_message_channels():
    if not message_channel_enabled():
        return {'items': []}
    return {
        'items': [
            {'id': 'in-app', 'name': '站内信', 'enabled': True, 'provider': 'internal'},
            {'id': 'sms-demo', 'name': '短信演示', 'enabled': False, 'provider': 'aliyun-sms'},
            {'id': 'wechat-mp', 'name': '微信模板消息', 'enabled': True, 'provider': 'wechat'},
        ],
    }


def sso_providers():
    if not sso_enabled():
        return {'items': []}
    return {
        'items': [
            {'id': 'oidc-demo', 'name': 'OIDC 演示', 'enabled': True},
            {'id': 'saml-demo', 'name': 'SAML 演示', 'enabled': False},
        ],
    }


def copilot_chat(state, user_id, body):
    if not copilot_enabled():
        return None
    message = str(body.get('message') or '').strip()
    if not message or len(message) > 4000:
        return 'validation'
    started = time.monotonic()
    view = ai_profiles_view(state, user_id)
    active = None
    if view['activeProfileId'] is not None:
        for item in view['profiles']:
            if item['id'] == view['activeProfileId']:
                active = item
                break
    prefix = f"【{active['model']}】" if active and active.get('enabled') else '【演示】'
    reply = f"{prefix} 已收到：{message[:500]}"
    latency_ms = max(1, int((time.monotonic() - started) * 1000))
    return {'reply': reply, 'latencyMs': latency_ms}


def _seed_menu(state, path, title, icon, permission, sort_order, page_key):
    if any(menu['path'] == path for menu in state['menus']):
        return
    admin = next(role for role in state['roles'] if role['code'] == 'admin')
    menu_id = state['next']['menus']
    state['next']['menus'] += 1
    state['menus'].append({
        'id': menu_id,
        'parentId': None,
        'path': path,
        'title': title,
        'icon': icon,
        'permission': permission,
        'sortOrder': sort_order,
        'visible': True,
        'pageKey': page_key,
        'type': 'page',
        'meta': {},
    })
    admin.setdefault('menuIds', []).append(menu_id)
    admin['menuIds'] = sorted(set(admin['menuIds']))


def ensure_plugins_support(state):
    if not plugins_enabled():
        return
    _seed_menu(state, '/admin/plugins', '插件管理', 'layers', 'menus:read', 58, 'plugins')


def ensure_webhooks_support(state):
    if not webhooks_enabled():
        return
    _seed_menu(state, '/admin/webhooks', 'Webhook', 'file', 'audit:read', 59, 'webhooks')


def ensure_message_channels_support(state):
    if not message_channel_enabled():
        return
    _seed_menu(state, '/admin/message-channels', '消息通道', 'layers', 'menus:read', 60, 'message-channels')