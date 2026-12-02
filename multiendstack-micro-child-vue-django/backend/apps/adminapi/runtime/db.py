"""SQLite persistence and migrations."""
import json
import os
import sqlite3
from pathlib import Path
from apps.adminapi.runtime.config import PERMISSION_ROWS, CODES
from apps.adminapi.runtime.errors import invalid
from apps.adminapi.runtime.errors import now
from apps.adminapi.runtime.errors import username_ok
from apps.adminapi.runtime.security import password_hash
from apps.adminapi.runtime.ai_studio import ensure_ai_studio_support
from apps.adminapi.runtime.service import ensure_ai_support, ensure_desktop_diag_support, ensure_micro_registry_support, ensure_observability_support, ensure_seed_role_permissions
from apps.adminapi.runtime.stage_cd import ensure_plugins_support, ensure_webhooks_support

def seed():
    username = os.environ.get('MULTIENDSTACK_ADMIN_USERNAME', 'admin')
    if not username_ok(username):
        raise RuntimeError('MULTIENDSTACK_ADMIN_USERNAME is invalid')
    password = password_hash(os.environ.get('MULTIENDSTACK_ADMIN_PASSWORD') or '123456')
    menus = [('/dashboard', '工作台', 'home', 'dashboard:read', 'dashboard'),
             ('/system/users', '用户管理', 'users', 'users:read', 'users'),
             ('/system/roles', '角色权限', 'shield', 'roles:read', 'roles'),
             ('/system/menus', '路由与菜单', 'layers', 'menus:read', 'menus'),
             ('/settings', '页面设置', 'monitor', None, 'settings')]
    return dict(version=1, next=dict(users=2, roles=4, menus=6, aiProfiles=1),
                users=[dict(id=1, username=username, displayName='系统管理员', email='admin@example.local', password=password, enabled=True, authVersion=1, roles=['admin'], createdAt=now())],
                roles=[dict(id=1, code='admin', name='超级管理员', builtIn=True, permissions=CODES[:], enabled=True),
                       dict(id=2, code='editor', name='编辑员', builtIn=False, permissions=['dashboard:read', 'users:read', 'users:write'], enabled=True),
                       dict(id=3, code='viewer', name='只读用户', builtIn=False, permissions=['dashboard:read', 'users:read'], enabled=True)],
                menus=[dict(id=i, parentId=None, path=p, title=title, icon=icon, permission=permission, sortOrder=i * 10, visible=True, pageKey=page, type='page', meta={}) for i, (p, title, icon, permission, page) in enumerate(menus, 1)],
                departments=[], settings={}, aiProfiles={}, aiActive={}, audit=[], sessions={}, attempts={})


def table_exists(db, name):
    return any(row['name'] == name and row['type'] == 'table' for row in db.execute("SELECT name,type FROM sqlite_master").fetchall())


def load_state(db):
    def rows(table):
        return [dict(row) for row in db.execute(f'SELECT * FROM {table}')]
    pc_v2 = table_exists(db, 'os_department')
    role_rows, assignments, role_permissions = rows('os_role'), rows('os_user_role'), rows('os_role_permission')
    role_menus = rows('os_role_menu') if pc_v2 else []
    state_roles = []
    for r in role_rows:
        item = dict(id=r['id'], code=r['code'], name=r['name'], builtIn=bool(r['built_in']),
                    permissions=[a['permission_code'] for a in role_permissions if a['role_id'] == r['id']])
        if pc_v2:
            item.update(enabled=bool(r['enabled']), remark=r['remark'], createdAt=r['created_at'],
                        menuIds=sorted(g['menu_id'] for g in role_menus if g['role_id'] == r['id']))
        state_roles.append(item)
    state_users = []
    for r in rows('os_user'):
        item = dict(id=r['id'], username=r['username'], displayName=r['display_name'], email=r['email'],
                    password=r['password_hash'], enabled=bool(r['enabled']), authVersion=r['auth_version'],
                    createdAt=r['created_at'], roles=[role['code'] for a in assignments if a['user_id'] == r['id'] for role in role_rows if role['id'] == a['role_id']])
        if pc_v2:
            item.update(phone=r['phone'], gender=r['gender'], deptId=r['dept_id'], remark=r['remark'], avatar=r['avatar'])
        state_users.append(item)
    state_menus = []
    for r in rows('os_menu'):
        item = dict(id=r['id'], parentId=r['parent_id'], path=r['path'], title=r['title'], icon=r['icon'], permission=r['permission'], sortOrder=r['sort_order'], visible=bool(r['visible']), pageKey=r['page_key'])
        if pc_v2:
            item.update(type=r['type'] or 'page', meta=json.loads(r['meta'] or '{}'))
        state_menus.append(item)
    departments = []
    if pc_v2:
        departments = [dict(id=r['id'], parentId=r['parent_id'], name=r['name'], sortOrder=r['sort_order'], enabled=bool(r['enabled']), leader=r['leader'], phone=r['phone'], email=r['email'], remark=r['remark'], createdAt=r['created_at']) for r in rows('os_department')]
    state = dict(version=1, next={r['name']: r['next_id'] for r in rows('os_sequence')},
                 users=state_users, roles=state_roles, menus=state_menus, departments=departments,
                 settings={str(r['user_id']): dict(theme=r['theme'], accent=r['accent'], layout=r['layout'], tags=bool(r['tags']), dense=bool(r['dense'])) for r in rows('os_page_setting')},
                 aiProfiles={}, aiActive={}, aiPrompts={}, aiKnowledge={}, aiCalls={},
                 audit=[dict(actor=r['actor'], action=r['action'], target=r['target'], createdAt=r['created_at']) for r in sorted(rows('os_audit'), key=lambda r: r['id'])],
                 sessions={r['id']: dict(userId=r['user_id'], authVersion=r['auth_version'], csrf=r['csrf'], expires=r['expires']) for r in rows('os_session')},
                 attempts={r['attempt_key']: dict(count=r['failures'], start=r['window_start']) for r in rows('os_login_attempt')})
    if table_exists(db, 'os_ai_profile'):
        for r in rows('os_ai_profile'):
            profiles = state['aiProfiles'].setdefault(r['user_id'], [])
            profiles.append(dict(id=r['id'], name=r['name'], providerId=r['provider_id'], baseUrl=r['base_url'], apiKey=r['api_key'],
                                 model=r['model'], systemPrompt=r['system_prompt'], environmentTag=r['environment_tag'],
                                 enabled=bool(r['enabled']), isDefault=bool(r['is_default']), note=r['note'], updatedAt=r['updated_at']))
        for profiles in state['aiProfiles'].values():
            profiles.sort(key=lambda item: (not item['isDefault'], item['id']))
        for r in rows('os_ai_active'):
            state['aiActive'][r['user_id']] = r['active_profile_id']
    if table_exists(db, 'os_ai_prompt'):
        for r in rows('os_ai_prompt'):
            state['aiPrompts'].setdefault(r['user_id'], []).append(
                dict(id=r['id'], name=r['name'], content=r['content'], variablesJson=r['variables_json'], updatedAt=r['updated_at'])
            )
    if table_exists(db, 'os_ai_knowledge'):
        for r in rows('os_ai_knowledge'):
            state['aiKnowledge'].setdefault(r['user_id'], []).append(
                dict(id=r['id'], name=r['name'], sourceUri=r['source_uri'], note=r['note'], updatedAt=r['updated_at'])
            )
    if table_exists(db, 'os_ai_call'):
        for r in rows('os_ai_call'):
            state['aiCalls'].setdefault(r['user_id'], []).append(dict(
                id=r['id'], profileId=r['profile_id'], promptId=r['prompt_id'], model=r['model'], status=r['status'],
                latencyMs=r['latency_ms'], errorMessage=r['error_message'], createdAt=r['created_at'],
            ))
    ensure_seed_role_permissions(state)
    ensure_ai_support(state)
    ensure_observability_support(state)
    ensure_micro_registry_support(state)
    ensure_desktop_diag_support(state)
    ensure_ai_studio_support(state)
    ensure_plugins_support(state)
    ensure_webhooks_support(state)
    return state


def relational_rows(s, pc_v2=False):
    if s is None:
        return {}
    role_ids = {r['code']: r['id'] for r in s['roles']}
    user_ids = {u['id'] for u in s['users']}
    rows = {}
    if pc_v2:
        rows['os_role'] = ('id,code,name,built_in,enabled,remark,created_at', 1, [(r['id'], r['code'], r['name'], int(r['builtIn']), int(r.get('enabled', True)), r.get('remark', ''), r.get('createdAt', '')) for r in s['roles']])
        rows['os_user'] = ('id,username,display_name,email,password_hash,enabled,auth_version,created_at,phone,gender,dept_id,remark,avatar', 1, [(r['id'], r['username'], r['displayName'], r['email'], r['password'], int(r['enabled']), r['authVersion'], r['createdAt'], r.get('phone', ''), r.get('gender', 'unknown') or 'unknown', r.get('deptId'), r.get('remark', ''), r.get('avatar', '')) for r in s['users']])
        rows['os_menu'] = ('id,parent_id,path,title,icon,permission,sort_order,visible,page_key,type,meta', 1, [(r['id'], r['parentId'], r['path'], r['title'], r['icon'], r['permission'], r['sortOrder'], int(r['visible']), r['pageKey'], r.get('type', 'page') or 'page', json.dumps(r.get('meta') or {}, separators=(',', ':'))) for r in s['menus']])
        rows['os_department'] = ('id,parent_id,name,sort_order,enabled,leader,phone,email,remark,created_at', 1, [(d['id'], d['parentId'], d['name'], d['sortOrder'], int(d['enabled']), d.get('leader', ''), d.get('phone', ''), d.get('email', ''), d.get('remark', ''), d['createdAt']) for d in s['departments']])
        rows['os_role_menu'] = ('role_id,menu_id', 2, [(r['id'], mid) for r in s['roles'] for mid in r.get('menuIds', []) if any(m['id'] == mid for m in s['menus'])])
    else:
        rows['os_role'] = ('id,code,name,built_in', 1, [(r['id'], r['code'], r['name'], int(r['builtIn'])) for r in s['roles']])
        rows['os_user'] = ('id,username,display_name,email,password_hash,enabled,auth_version,created_at', 1, [(r['id'], r['username'], r['displayName'], r['email'], r['password'], int(r['enabled']), r['authVersion'], r['createdAt']) for r in s['users']])
        rows['os_menu'] = ('id,parent_id,path,title,icon,permission,sort_order,visible,page_key', 1, [(r['id'], r['parentId'], r['path'], r['title'], r['icon'], r['permission'], r['sortOrder'], int(r['visible']), r['pageKey']) for r in s['menus']])
    rows.update({
        'os_user_role': ('user_id,role_id', 2, [(u['id'], role_ids[code]) for u in s['users'] for code in u['roles']]),
        'os_role_permission': ('role_id,permission_code', 2, [(r['id'], code) for r in s['roles'] for code in r['permissions']]),
        'os_page_setting': ('user_id,theme,accent,layout,tags,dense', 1, [(int(uid), r['theme'], r['accent'], r['layout'], int(r['tags']), int(r['dense'])) for uid, r in s['settings'].items() if int(uid) in user_ids]),
        'os_audit': ('id,actor,action,target,created_at', 1, [(i, r['actor'], r['action'], r['target'], r['createdAt']) for i, r in enumerate(s['audit'], 1)]),
        'os_session': ('id,user_id,auth_version,csrf,expires', 1, [(sid, r.get('userId'), r.get('authVersion'), r['csrf'], r['expires']) for sid, r in s['sessions'].items() if not r.get('userId') or r['userId'] in user_ids]),
        'os_login_attempt': ('attempt_key,failures,window_start', 1, [(key, r['count'], r['start']) for key, r in s['attempts'].items()]),
        'os_sequence': ('name,next_id', 1, list(s['next'].items())),
        'os_ai_profile': ('id,user_id,name,provider_id,base_url,api_key,model,system_prompt,environment_tag,enabled,is_default,note,updated_at', 1, [
            (r['id'], int(uid), r['name'], r['providerId'], r['baseUrl'], r.get('apiKey') or '', r['model'], r.get('systemPrompt') or '',
             r['environmentTag'], int(r['enabled']), int(r['isDefault']), r.get('note') or '', r['updatedAt'])
            for uid, lst in (s.get('aiProfiles') or {}).items() for r in lst if int(uid) in user_ids
        ]),
        'os_ai_active': ('user_id,active_profile_id', 1, [(int(uid), active) for uid, active in (s.get('aiActive') or {}).items() if int(uid) in user_ids]),
        'os_ai_prompt': ('id,user_id,name,content,variables_json,updated_at', 1, [
            (r['id'], int(uid), r['name'], r['content'], r.get('variablesJson') or '{}', r['updatedAt'])
            for uid, lst in (s.get('aiPrompts') or {}).items() for r in lst if int(uid) in user_ids
        ]),
        'os_ai_knowledge': ('id,user_id,name,source_uri,note,updated_at', 1, [
            (r['id'], int(uid), r['name'], r['sourceUri'], r.get('note') or '', r['updatedAt'])
            for uid, lst in (s.get('aiKnowledge') or {}).items() for r in lst if int(uid) in user_ids
        ]),
        'os_ai_call': ('id,user_id,profile_id,prompt_id,model,status,latency_ms,error_message,created_at', 1, [
            (r['id'], int(uid), r.get('profileId'), r.get('promptId'), r['model'], r['status'], r['latencyMs'], r.get('errorMessage'), r['createdAt'])
            for uid, lst in (s.get('aiCalls') or {}).items() for r in lst if int(uid) in user_ids
        ]),
    })
    return rows


def save_state(db, state, previous=None):
    pc_v2 = table_exists(db, 'os_department')
    if not pc_v2:
        current = relational_rows(state, pc_v2=False)
        for table in ['os_role', 'os_user', 'os_user_role', 'os_role_permission', 'os_menu', 'os_page_setting', 'os_audit', 'os_session', 'os_login_attempt', 'os_sequence']:
            column_text, _, values = current[table]
            sql = f"INSERT INTO {table} ({column_text}) VALUES ({','.join('?' for _ in column_text.split(','))})"
            for row in values:
                db.execute(sql, row)
        return
    current, before = relational_rows(state, pc_v2=True), relational_rows(previous, pc_v2=True)
    for table in ['os_session', 'os_page_setting', 'os_ai_active', 'os_ai_profile', 'os_ai_prompt', 'os_ai_knowledge', 'os_ai_call', 'os_user_role', 'os_role_permission', 'os_role_menu', 'os_menu', 'os_user', 'os_role', 'os_department', 'os_audit', 'os_login_attempt', 'os_sequence']:
        column_text, count, rows = current.get(table, ('', 0, []))
        if not column_text:
            continue
        columns = column_text.split(',')
        kept = {row[:count] for row in rows}
        for row in before.get(table, ('', 0, []))[2]:
            if row[:count] not in kept:
                db.execute(f"DELETE FROM {table} WHERE {' AND '.join(c + '=?' for c in columns[:count])}", row[:count])
    for table in ['os_department', 'os_role', 'os_user', 'os_menu', 'os_user_role', 'os_role_permission', 'os_role_menu', 'os_page_setting', 'os_ai_profile', 'os_ai_active', 'os_ai_prompt', 'os_ai_knowledge', 'os_ai_call', 'os_audit', 'os_session', 'os_login_attempt', 'os_sequence']:
        column_text, count, rows = current.get(table, ('', 0, []))
        if not column_text:
            continue
        columns = column_text.split(',')
        old = {row[:count]: row for row in before.get(table, ('', 0, []))[2]}
        action = 'DO UPDATE SET ' + ','.join(c + '=excluded.' + c for c in columns[count:]) if len(columns) > count else 'DO NOTHING'
        sql = f"INSERT INTO {table} ({column_text}) VALUES ({','.join('?' for _ in columns)}) ON CONFLICT ({','.join(columns[:count])}) {action}"
        for row in rows:
            if old.get(row[:count]) != row:
                db.execute(sql, row)


def ensure_ai_tables(db):
    db.executescript("""
CREATE TABLE IF NOT EXISTS os_ai_profile (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, provider_id TEXT NOT NULL, base_url TEXT NOT NULL, api_key TEXT NOT NULL, model TEXT NOT NULL, system_prompt TEXT NOT NULL, environment_tag TEXT NOT NULL, enabled INTEGER NOT NULL, is_default INTEGER NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_ai_active (user_id INTEGER PRIMARY KEY REFERENCES os_user(id) ON DELETE CASCADE, active_profile_id INTEGER REFERENCES os_ai_profile(id) ON DELETE SET NULL);
CREATE INDEX IF NOT EXISTS os_ai_profile_user_idx ON os_ai_profile(user_id);
CREATE TABLE IF NOT EXISTS os_ai_prompt (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, content TEXT NOT NULL, variables_json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_ai_knowledge (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, source_uri TEXT NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_ai_call (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, profile_id INTEGER REFERENCES os_ai_profile(id) ON DELETE SET NULL, prompt_id INTEGER REFERENCES os_ai_prompt(id) ON DELETE SET NULL, model TEXT NOT NULL, status TEXT NOT NULL, latency_ms INTEGER NOT NULL, error_message TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS os_ai_prompt_user_idx ON os_ai_prompt(user_id);
CREATE INDEX IF NOT EXISTS os_ai_knowledge_user_idx ON os_ai_knowledge(user_id);
CREATE INDEX IF NOT EXISTS os_ai_call_user_idx ON os_ai_call(user_id);
""")


def migrate_pc(db):
    db.execute('BEGIN IMMEDIATE')
    try:
        version = db.execute('SELECT version FROM os_schema_version').fetchone()
        if version and version['version'] == 2:
            db.commit()
            return
        statements = """
CREATE TABLE os_department(id INTEGER PRIMARY KEY,parent_id INTEGER REFERENCES os_department(id) DEFERRABLE INITIALLY DEFERRED,name TEXT NOT NULL,sort_order INTEGER NOT NULL,enabled INTEGER NOT NULL,leader TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',email TEXT NOT NULL DEFAULT '',remark TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL);
ALTER TABLE os_user ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE os_user ADD COLUMN gender TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE os_user ADD COLUMN dept_id INTEGER REFERENCES os_department(id);
ALTER TABLE os_user ADD COLUMN remark TEXT NOT NULL DEFAULT '';
ALTER TABLE os_user ADD COLUMN avatar TEXT NOT NULL DEFAULT '';
ALTER TABLE os_role ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE os_role ADD COLUMN remark TEXT NOT NULL DEFAULT '';
ALTER TABLE os_role ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
ALTER TABLE os_menu ADD COLUMN type TEXT NOT NULL DEFAULT 'page';
ALTER TABLE os_menu ADD COLUMN meta TEXT NOT NULL DEFAULT '{}';
CREATE TABLE os_role_menu(role_id INTEGER NOT NULL REFERENCES os_role(id) ON DELETE CASCADE,menu_id INTEGER NOT NULL REFERENCES os_menu(id) ON DELETE CASCADE,PRIMARY KEY(role_id,menu_id));
CREATE INDEX os_user_department_idx ON os_user(dept_id);
CREATE INDEX os_department_parent_idx ON os_department(parent_id);
""".strip().split(';')
        for stmt in statements:
            stmt = stmt.strip()
            if not stmt:
                continue
            try:
                db.execute(stmt)
            except sqlite3.OperationalError as error:
                if 'duplicate column' not in str(error):
                    raise
        for row in PERMISSION_ROWS:
            db.execute('INSERT OR IGNORE INTO os_permission VALUES (?,?,?)', row)
        admin_id = db.execute("SELECT id FROM os_role WHERE code='admin'").fetchone()['id']
        for code in CODES:
            db.execute('INSERT OR IGNORE INTO os_role_permission VALUES (?,?)', (admin_id, code))
        stamp = now()
        db.execute("UPDATE os_role SET created_at=? WHERE created_at=''", (stamp,))
        db.execute("UPDATE os_menu SET title='角色管理' WHERE path='/system/roles' AND title='角色权限'")
        db.execute("UPDATE os_menu SET title='菜单管理' WHERE path='/system/menus' AND title='路由与菜单'")
        next_menu = db.execute("SELECT next_id FROM os_sequence WHERE name='menus'").fetchone()['next_id']
        if not db.execute("SELECT id FROM os_menu WHERE path='/system/departments'").fetchone():
            db.execute('INSERT INTO os_menu(id,path,title,icon,permission,sort_order,visible,page_key) VALUES (?,?,?,?,?,?,?,?)', (next_menu, '/system/departments', '部门管理', 'folder', 'departments:read', 45, 1, 'departments'))
            db.execute("UPDATE os_sequence SET next_id=? WHERE name='menus'", (next_menu + 1,))
        db.execute("INSERT OR IGNORE INTO os_department(id,name,sort_order,enabled,created_at) VALUES (1,?,?,?,?)", ('默认部门', 10, 1, stamp))
        db.execute("INSERT OR IGNORE INTO os_sequence VALUES ('departments',2)")
        menus = [dict(row) for row in db.execute('SELECT * FROM os_menu')]
        roles = [dict(row) for row in db.execute('SELECT * FROM os_role')]
        grants = [dict(row) for row in db.execute('SELECT * FROM os_role_permission')]
        for role in roles:
            for menu in menus:
                permissions = [g['permission_code'] for g in grants if g['role_id'] == role['id']]
                allowed, seen, current = True, set(), menu
                while current:
                    if current['id'] in seen or (current['permission'] and current['permission'] not in permissions):
                        allowed = False
                        break
                    seen.add(current['id'])
                    current = next((m for m in menus if m['id'] == current['parent_id']), None)
                if role['code'] == 'admin' or allowed:
                    db.execute('INSERT OR IGNORE INTO os_role_menu VALUES (?,?)', (role['id'], menu['id']))
        db.execute('UPDATE os_schema_version SET version=2')
        db.commit()
    except Exception:
        db.rollback()
        raise


