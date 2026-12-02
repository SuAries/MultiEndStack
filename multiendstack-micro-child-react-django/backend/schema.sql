-- MultiEndStack admin schema v1. All identifiers are language independent.
-- PC v2 columns/tables are applied transactionally at startup by migrate_pc() in server.py.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS os_schema_version (version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS os_security_lock (id INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS os_sequence (name TEXT PRIMARY KEY, next_id INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS os_user (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, email TEXT NOT NULL, password_hash TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), auth_version INTEGER NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_role (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, built_in INTEGER NOT NULL CHECK(built_in IN (0,1)));
CREATE TABLE IF NOT EXISTS os_permission (code TEXT PRIMARY KEY, name TEXT NOT NULL, module TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_user_role (user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, role_id INTEGER NOT NULL REFERENCES os_role(id) ON DELETE RESTRICT, PRIMARY KEY(user_id,role_id));
CREATE TABLE IF NOT EXISTS os_role_permission (role_id INTEGER NOT NULL REFERENCES os_role(id) ON DELETE CASCADE, permission_code TEXT NOT NULL REFERENCES os_permission(code) ON DELETE RESTRICT, PRIMARY KEY(role_id,permission_code));
CREATE TABLE IF NOT EXISTS os_menu (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES os_menu(id) DEFERRABLE INITIALLY DEFERRED, path TEXT NOT NULL UNIQUE, title TEXT NOT NULL, icon TEXT NOT NULL, permission TEXT REFERENCES os_permission(code), sort_order INTEGER NOT NULL CHECK(sort_order BETWEEN 0 AND 10000), visible INTEGER NOT NULL CHECK(visible IN (0,1)), page_key TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_page_setting (user_id INTEGER PRIMARY KEY REFERENCES os_user(id) ON DELETE CASCADE, theme TEXT NOT NULL, accent TEXT NOT NULL, layout TEXT NOT NULL, tags INTEGER NOT NULL, dense INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS os_ai_profile (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES os_user(id) ON DELETE CASCADE, name TEXT NOT NULL, provider_id TEXT NOT NULL, base_url TEXT NOT NULL, api_key TEXT NOT NULL, model TEXT NOT NULL, system_prompt TEXT NOT NULL, environment_tag TEXT NOT NULL, enabled INTEGER NOT NULL, is_default INTEGER NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_ai_active (user_id INTEGER PRIMARY KEY REFERENCES os_user(id) ON DELETE CASCADE, active_profile_id INTEGER REFERENCES os_ai_profile(id) ON DELETE SET NULL);
CREATE INDEX IF NOT EXISTS os_ai_profile_user_idx ON os_ai_profile(user_id);
CREATE TABLE IF NOT EXISTS os_audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS os_session (id TEXT PRIMARY KEY, user_id INTEGER REFERENCES os_user(id) ON DELETE CASCADE, auth_version INTEGER, csrf TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS os_login_attempt (attempt_key TEXT PRIMARY KEY, failures INTEGER NOT NULL, window_start INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS os_user_role_role_idx ON os_user_role(role_id);
CREATE INDEX IF NOT EXISTS os_menu_parent_idx ON os_menu(parent_id);
CREATE INDEX IF NOT EXISTS os_session_expiry_idx ON os_session(expires);
