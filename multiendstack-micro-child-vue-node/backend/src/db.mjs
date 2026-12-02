/** SQLite schema bootstrap, state load/save, and migrations. */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { permissionRows, CODES } from './config.mjs';
import { invalid, now, usernameOK } from './errors.mjs';
import { passwordHash, token } from './security.mjs';
import { ensureAiSupport, ensureAiStudioSupport, ensureDesktopDiagSupport, ensureMicroRegistrySupport, ensureObservabilitySupport, ensureSeedRolePermissions } from './service.mjs';
import { ensureMessageChannelsSupport, ensurePluginsSupport, ensureWebhooksSupport } from './stage_cd.mjs';
function seed() {
  const username = process.env.MULTIENDSTACK_ADMIN_USERNAME || 'admin';
  if (!usernameOK(username)) throw new Error('MULTIENDSTACK_ADMIN_USERNAME is invalid');
  const password = passwordHash(process.env.MULTIENDSTACK_ADMIN_PASSWORD || '123456');
  return { version: 1, next: { users: 2, roles: 4, menus: 7, aiProfiles: 1, aiPrompts: 1, aiKnowledge: 1, aiCalls: 1 },
    users: [{ id: 1, username, displayName: '系统管理员', email: 'admin@example.local', password, enabled: true, authVersion: 1, roles: ['admin'], createdAt: now() }],
    roles: [{ id: 1, code: 'admin', name: '超级管理员', builtIn: true, permissions: CODES },
      { id: 2, code: 'editor', name: '编辑员', builtIn: false, permissions: ['dashboard:read', 'users:read', 'users:write'] },
      { id: 3, code: 'viewer', name: '只读用户', builtIn: false, permissions: ['dashboard:read', 'users:read'] }],
    menus: [['/dashboard', '工作台', 'home', 'dashboard:read', 'dashboard'], ['/system/users', '用户管理', 'users', 'users:read', 'users'], ['/system/roles', '角色权限', 'shield', 'roles:read', 'roles'], ['/system/menus', '路由与菜单', 'layers', 'menus:read', 'menus'], ['/settings', '页面设置', 'monitor', null, 'settings'], ['/ai/settings', 'AI 接口设置', 'settings', 'ai:read', 'ai-settings']].map(([p, title, icon, permission, pageKey], i) => ({ id: i + 1, parentId: null, path: p, title, icon, permission, sortOrder: (i + 1) * 10, visible: true, pageKey, type: 'page', meta: {} })),
    settings: {}, aiProfiles: {}, aiActive: {}, aiPrompts: {}, aiKnowledge: {}, aiCalls: {}, audit: [], sessions: {}, attempts: {} };
}
let dbFile = process.env.MULTIENDSTACK_DB_URL || process.env.MULTIENDSTACK_DB_FILE || 'data/multiendstack-node.sqlite';
if (dbFile.startsWith('sqlite:')) dbFile = dbFile.slice(7).replace(/^\/\//, '');
else if (/^[a-z][a-z0-9+.-]*:/i.test(dbFile)) throw new Error('Only SQLite URLs are supported; see docs/backend-variants.md');
if (dbFile !== ':memory:') mkdirSync(path.dirname(path.resolve(dbFile)), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(dbFile);
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000');
db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const all = (table) => db.prepare(`SELECT * FROM ${table}`).all();
function loadStateLegacy() {
  const roleRows = all('os_role'), assignments = all('os_user_role'), rolePermissions = all('os_role_permission');
  return { version: 1, next: Object.fromEntries(all('os_sequence').map(r => [r.name, r.next_id])),
    users: all('os_user').map(r => ({ id: r.id, username: r.username, displayName: r.display_name, email: r.email, password: r.password_hash, enabled: !!r.enabled, authVersion: r.auth_version, createdAt: r.created_at, roles: assignments.filter(a => a.user_id === r.id).map(a => roleRows.find(role => role.id === a.role_id).code) })),
    roles: roleRows.map(r => ({ id: r.id, code: r.code, name: r.name, builtIn: !!r.built_in, permissions: rolePermissions.filter(a => a.role_id === r.id).map(a => a.permission_code) })),
    menus: all('os_menu').map(r => ({ id: r.id, parentId: r.parent_id, path: r.path, title: r.title, icon: r.icon, permission: r.permission, sortOrder: r.sort_order, visible: !!r.visible, pageKey: r.page_key })),
    settings: Object.fromEntries(all('os_page_setting').map(r => [r.user_id, { theme: r.theme, accent: r.accent, layout: r.layout, tags: !!r.tags, dense: !!r.dense }])),
    audit: all('os_audit').sort((a,b) => a.id-b.id).map(r => ({ actor: r.actor, action: r.action, target: r.target, createdAt: r.created_at })),
    sessions: Object.fromEntries(all('os_session').map(r => [r.id, { userId: r.user_id, authVersion: r.auth_version, csrf: r.csrf, expires: r.expires }])),
    attempts: Object.fromEntries(all('os_login_attempt').map(r => [r.attempt_key, { count: r.failures, start: r.window_start }])) };
}
function relationalRowsLegacy(s) {
  if (!s) return {};
  return {
    os_role: ['id,code,name,built_in', 1, s.roles.map(r => [r.id,r.code,r.name,+r.builtIn])],
    os_user: ['id,username,display_name,email,password_hash,enabled,auth_version,created_at', 1, s.users.map(r => [r.id,r.username,r.displayName,r.email,r.password,+r.enabled,r.authVersion,r.createdAt])],
    os_user_role: ['user_id,role_id', 2, s.users.flatMap(u => u.roles.map(code => [u.id,s.roles.find(r => r.code === code).id]))],
    os_role_permission: ['role_id,permission_code', 2, s.roles.flatMap(r => r.permissions.map(code => [r.id,code]))],
    os_menu: ['id,parent_id,path,title,icon,permission,sort_order,visible,page_key', 1, s.menus.map(r => [r.id,r.parentId,r.path,r.title,r.icon,r.permission,r.sortOrder,+r.visible,r.pageKey])],
    os_page_setting: ['user_id,theme,accent,layout,tags,dense', 1, Object.entries(s.settings).filter(([id]) => s.users.some(u => u.id === +id)).map(([id,r]) => [+id,r.theme,r.accent,r.layout,+r.tags,+r.dense])],
    os_audit: ['id,actor,action,target,created_at', 1, s.audit.map((r,i) => [i+1,r.actor,r.action,r.target,r.createdAt])],
    os_session: ['id,user_id,auth_version,csrf,expires', 1, Object.entries(s.sessions).filter(([,r]) => !r.userId || s.users.some(u => u.id === r.userId)).map(([id,r]) => [id,r.userId ?? null,r.authVersion ?? null,r.csrf,r.expires])],
    os_login_attempt: ['attempt_key,failures,window_start', 1, Object.entries(s.attempts).map(([id,r]) => [id,r.count,r.start])],
    os_sequence: ['name,next_id', 1, Object.entries(s.next)],
  };
}
function saveState(s, previous) {
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='os_department'").get()) {
    const rows = relationalRowsLegacy(s);
    for (const [table,[columns,,values]] of Object.entries(rows)) { const statement=db.prepare(`INSERT INTO ${table} (${columns}) VALUES (${columns.split(',').map(()=>'?').join(',')})`); for(const row of values)statement.run(...row); }
    return;
  }
  const current = relationalRows(s), before = relationalRows(previous);
  const key = (row, count) => JSON.stringify(row.slice(0, count));
  // Update only changed rows. Ordinary reads must not rewrite business tables or audit history.
  for (const table of ['os_session','os_page_setting','os_ai_active','os_ai_profile','os_ai_prompt','os_ai_knowledge','os_ai_call','os_user_role','os_role_permission','os_role_menu','os_menu','os_user','os_role','os_department','os_audit','os_login_attempt','os_sequence']) {
    const [columnText, count, rows] = current[table];
    const kept = new Set(rows.map(row => key(row, count)));
    const columns = columnText.split(',');
    const removed = (before[table]?.[2] ?? []).filter(row => !kept.has(key(row, count)));
    if (removed.length) {
      const statement = db.prepare(`DELETE FROM ${table} WHERE ${columns.slice(0,count).map(column => `${column}=?`).join(' AND ')}`);
      for (const row of removed) statement.run(...row.slice(0,count));
    }
  }
  for (const table of ['os_department','os_role','os_user','os_menu','os_user_role','os_role_permission','os_role_menu','os_page_setting','os_ai_profile','os_ai_active','os_ai_prompt','os_ai_knowledge','os_ai_call','os_audit','os_session','os_login_attempt','os_sequence']) {
    const [columnText, count, rows] = current[table], columns = columnText.split(',');
    const old = new Map((before[table]?.[2] ?? []).map(row => [key(row,count), JSON.stringify(row)]));
    const changed = rows.filter(row => old.get(key(row,count)) !== JSON.stringify(row));
    if (!changed.length) continue;
    const action = columns.length === count ? 'DO NOTHING' : `DO UPDATE SET ${columns.slice(count).map(column => `${column}=excluded.${column}`).join(',')}`;
    const statement = db.prepare(`INSERT INTO ${table} (${columnText}) VALUES (${columns.map(() => '?').join(',')}) ON CONFLICT (${columns.slice(0,count).join(',')}) ${action}`);
    for (const row of changed) statement.run(...row);
  }
}
db.exec('BEGIN IMMEDIATE');
try {
  const version = db.prepare('SELECT version FROM os_schema_version').get();
  if (!version) {
    db.prepare('INSERT INTO os_schema_version VALUES (1)').run();
    db.exec('INSERT INTO os_security_lock VALUES (1),(2)');
    const permissionInsert = db.prepare('INSERT INTO os_permission VALUES (?,?,?)');
    for (const row of permissionRows) permissionInsert.run(...row);
    saveState(seed());
  } else if (![1,2].includes(version.version)) throw new Error('Unsupported database schema version');
  db.exec('COMMIT');
} catch (error) { db.exec('ROLLBACK'); throw error; }

function migratePC() {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('SELECT version FROM os_schema_version').get().version === 2) { db.exec('COMMIT'); return; }
    db.exec(`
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
    `);
    const p = db.prepare('INSERT OR IGNORE INTO os_permission VALUES (?,?,?)');
    for (const row of permissionRows) p.run(...row);
    const admin = db.prepare("SELECT id FROM os_role WHERE code='admin'").get().id;
    const rp = db.prepare('INSERT OR IGNORE INTO os_role_permission VALUES (?,?)');
    for (const code of CODES) rp.run(admin, code);
    db.prepare("UPDATE os_role SET created_at=? WHERE created_at=''").run(now());
    db.prepare("UPDATE os_menu SET title='角色管理' WHERE path='/system/roles' AND title='角色权限'").run();
    db.prepare("UPDATE os_menu SET title='菜单管理' WHERE path='/system/menus' AND title='路由与菜单'").run();
    const nextMenu = db.prepare("SELECT next_id FROM os_sequence WHERE name='menus'").get().next_id;
    if (!db.prepare("SELECT id FROM os_menu WHERE path='/system/departments'").get()) {
      db.prepare('INSERT INTO os_menu(id,path,title,icon,permission,sort_order,visible,page_key) VALUES (?,?,?,?,?,?,?,?)').run(nextMenu, '/system/departments', '部门管理', 'folder', 'departments:read', 45, 1, 'departments');
      db.prepare("UPDATE os_sequence SET next_id=? WHERE name='menus'").run(nextMenu + 1);
    }
    db.prepare('INSERT INTO os_department(id,name,sort_order,enabled,created_at) VALUES (1,?,?,?,?)').run('默认部门', 10, 1, now());
    db.prepare("INSERT INTO os_sequence VALUES ('departments',2)").run();
    const menus = all('os_menu'), roles = all('os_role'), grants = all('os_role_permission');
    const rm = db.prepare('INSERT INTO os_role_menu VALUES (?,?)');
    for (const role of roles) for (const menu of menus) {
      const permissions = grants.filter(g => g.role_id === role.id).map(g => g.permission_code);
      let current = menu; const seen = new Set(); let allowed = true;
      while (current) { if (seen.has(current.id) || (current.permission && !permissions.includes(current.permission))) { allowed = false; break; } seen.add(current.id); current = menus.find(m => m.id === current.parent_id); }
      if (role.code === 'admin' || allowed) rm.run(role.id, menu.id);
    }
    db.exec('UPDATE os_schema_version SET version=2');
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
function loadState() {
  const s = loadStateLegacy(), users = all('os_user'), roles = all('os_role'), menus = all('os_menu'), grants = all('os_role_menu');
  for (const u of s.users) { const r = users.find(v => v.id === u.id); Object.assign(u, { phone: r.phone, gender: r.gender, deptId: r.dept_id, remark: r.remark, avatar: r.avatar }); }
  for (const role of s.roles) { const r = roles.find(v => v.id === role.id); Object.assign(role, { enabled: !!r.enabled, remark: r.remark, createdAt: r.created_at, menuIds: grants.filter(g => g.role_id === role.id).map(g => g.menu_id).sort((a,b) => a-b) }); }
  for (const m of s.menus) { const r = menus.find(v => v.id === m.id); Object.assign(m, { type: r.type, meta: JSON.parse(r.meta) }); }
  s.departments = all('os_department').map(r => ({ id:r.id,parentId:r.parent_id,name:r.name,sortOrder:r.sort_order,enabled:!!r.enabled,leader:r.leader,phone:r.phone,email:r.email,remark:r.remark,createdAt:r.created_at }));
  s.aiProfiles = {};
  s.aiActive = {};
  if (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='os_ai_profile'").get()) {
    for (const row of all('os_ai_profile')) {
      const list = s.aiProfiles[row.user_id] || (s.aiProfiles[row.user_id] = []);
      list.push({
        id: row.id,
        name: row.name,
        providerId: row.provider_id,
        baseUrl: row.base_url,
        apiKey: row.api_key,
        model: row.model,
        systemPrompt: row.system_prompt,
        environmentTag: row.environment_tag,
        enabled: !!row.enabled,
        isDefault: !!row.is_default,
        note: row.note,
        updatedAt: row.updated_at,
      });
    }
    for (const list of Object.values(s.aiProfiles)) list.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.id - b.id);
    for (const row of all('os_ai_active')) s.aiActive[row.user_id] = row.active_profile_id ?? null;
  }
  s.aiPrompts = {};
  s.aiKnowledge = {};
  s.aiCalls = {};
  for (const table of ['os_ai_prompt', 'os_ai_knowledge', 'os_ai_call']) {
    if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)) continue;
    for (const row of all(table)) {
      const uid = row.user_id;
      if (table === 'os_ai_prompt') {
        const list = s.aiPrompts[uid] || (s.aiPrompts[uid] = []);
        list.push({ id: row.id, name: row.name, content: row.content, variablesJson: row.variables_json, updatedAt: row.updated_at });
      } else if (table === 'os_ai_knowledge') {
        const list = s.aiKnowledge[uid] || (s.aiKnowledge[uid] = []);
        list.push({ id: row.id, name: row.name, sourceUri: row.source_uri, note: row.note, updatedAt: row.updated_at });
      } else {
        const list = s.aiCalls[uid] || (s.aiCalls[uid] = []);
        list.push({
          id: row.id,
          profileId: row.profile_id ?? null,
          promptId: row.prompt_id ?? null,
          model: row.model,
          status: row.status,
          latencyMs: row.latency_ms,
          errorMessage: row.error_message ?? null,
          createdAt: row.created_at,
        });
      }
    }
  }
  ensureSeedRolePermissions(s);
  ensureAiSupport(s);
  ensureObservabilitySupport(s);
  ensureMicroRegistrySupport(s);
  ensureDesktopDiagSupport(s);
  ensureAiStudioSupport(s);
  ensurePluginsSupport(s);
  ensureWebhooksSupport(s);
  ensureMessageChannelsSupport(s);
  return s;
}
function relationalRows(s) {
  const rows = relationalRowsLegacy(s); if (!s) return rows;
  rows.os_department = ['id,parent_id,name,sort_order,enabled,leader,phone,email,remark,created_at',1,(s.departments || []).map(r => [r.id,r.parentId,r.name,r.sortOrder,+r.enabled,r.leader,r.phone,r.email,r.remark || '',r.createdAt])];
  rows.os_role_menu = ['role_id,menu_id',2,s.roles.flatMap(r => (r.menuIds || []).filter(id => s.menus.some(m => m.id === id)).map(id => [r.id,id]))];
  rows.os_user = ['id,username,display_name,email,password_hash,enabled,auth_version,created_at,phone,gender,dept_id,remark,avatar',1,s.users.map(r => [r.id,r.username,r.displayName,r.email,r.password,+r.enabled,r.authVersion,r.createdAt,r.phone || '',r.gender || 'unknown',r.deptId ?? null,r.remark || '',r.avatar || ''])];
  rows.os_role = ['id,code,name,built_in,enabled,remark,created_at',1,s.roles.map(r => [r.id,r.code,r.name,+r.builtIn,r.enabled === false ? 0 : 1,r.remark || '',r.createdAt || now()])];
  rows.os_menu = ['id,parent_id,path,title,icon,permission,sort_order,visible,page_key,type,meta',1,s.menus.map(r => [r.id,r.parentId,r.path,r.title,r.icon,r.permission,r.sortOrder,+r.visible,r.pageKey,r.type || 'page',JSON.stringify(r.meta || {})])];
  const profileRows = Object.entries(s.aiProfiles || {}).flatMap(([userId, list]) =>
    list.map((r) => [r.id, +userId, r.name, r.providerId, r.baseUrl, r.apiKey || '', r.model, r.systemPrompt || '', r.environmentTag, +!!r.enabled, +!!r.isDefault, r.note || '', r.updatedAt]),
  );
  rows.os_ai_profile = ['id,user_id,name,provider_id,base_url,api_key,model,system_prompt,environment_tag,enabled,is_default,note,updated_at', 1, profileRows];
  rows.os_ai_active = ['user_id,active_profile_id', 1, Object.entries(s.aiActive || {}).map(([userId, activeId]) => [+userId, activeId])];
  rows.os_ai_prompt = [
    'id,user_id,name,content,variables_json,updated_at',
    1,
    Object.entries(s.aiPrompts || {}).flatMap(([userId, list]) =>
      list.map((r) => [r.id, +userId, r.name, r.content, r.variablesJson || '{}', r.updatedAt]),
    ),
  ];
  rows.os_ai_knowledge = [
    'id,user_id,name,source_uri,note,updated_at',
    1,
    Object.entries(s.aiKnowledge || {}).flatMap(([userId, list]) =>
      list.map((r) => [r.id, +userId, r.name, r.sourceUri, r.note || '', r.updatedAt]),
    ),
  ];
  rows.os_ai_call = [
    'id,user_id,profile_id,prompt_id,model,status,latency_ms,error_message,created_at',
    1,
    Object.entries(s.aiCalls || {}).flatMap(([userId, list]) =>
      list.map((r) => [r.id, +userId, r.profileId, r.promptId, r.model, r.status, r.latencyMs, r.errorMessage, r.createdAt]),
    ),
  ];
  return rows;
}
function ensureAiTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS os_ai_profile (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, provider_id TEXT NOT NULL, base_url TEXT NOT NULL, api_key TEXT NOT NULL, model TEXT NOT NULL, system_prompt TEXT NOT NULL, environment_tag TEXT NOT NULL, enabled INTEGER NOT NULL, is_default INTEGER NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS os_ai_active (user_id INTEGER PRIMARY KEY REFERENCES os_user(id) ON DELETE CASCADE, active_profile_id INTEGER REFERENCES os_ai_profile(id) ON DELETE SET NULL);
    CREATE INDEX IF NOT EXISTS os_ai_profile_user_idx ON os_ai_profile(user_id);
    CREATE TABLE IF NOT EXISTS os_ai_prompt (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, content TEXT NOT NULL, variables_json TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS os_ai_knowledge (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, source_uri TEXT NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS os_ai_call (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, profile_id INTEGER REFERENCES os_ai_profile(id) ON DELETE SET NULL, prompt_id INTEGER REFERENCES os_ai_prompt(id) ON DELETE SET NULL, model TEXT NOT NULL, status TEXT NOT NULL, latency_ms INTEGER NOT NULL, error_message TEXT, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS os_ai_prompt_user_idx ON os_ai_prompt(user_id);
    CREATE INDEX IF NOT EXISTS os_ai_knowledge_user_idx ON os_ai_knowledge(user_id);
    CREATE INDEX IF NOT EXISTS os_ai_call_user_idx ON os_ai_call(user_id);
  `);
}

migratePC();
ensureAiTables();

export function database() {
  return db;
}

export { seed, loadState, saveState, migratePC, ensureAiTables, loadStateLegacy, relationalRows, relationalRowsLegacy };
