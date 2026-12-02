"""Security behavior tests run by `python3 -m unittest discover -s tests`."""
import os
import sqlite3
import unittest
from pathlib import Path

import server


class SecurityTests(unittest.TestCase):
    def test_password_bounds_and_verification(self):
        for password in ['short', '中' * 25, None]:
            with self.assertRaises(server.ApiError):
                server.password_hash(password)
        encoded = server.password_hash('Valid-password-2026!')
        self.assertTrue(server.matches('Valid-password-2026!', encoded))
        self.assertFalse(server.matches('Different-password-2026!', encoded))
        self.assertFalse(server.matches('Valid-password-2026!', 'malformed'))

    def test_migrate_pc_seeds_departments_contract(self):
        os.environ['MULTIENDSTACK_ADMIN_PASSWORD'] = 'Test-only-password-2026!'
        os.environ['MULTIENDSTACK_ADMIN_USERNAME'] = 'admin'
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        db.executescript(Path(__file__).resolve().parents[1].joinpath('schema.sql').read_text())
        db.execute('BEGIN IMMEDIATE')
        db.execute('INSERT INTO os_schema_version VALUES (1)')
        db.executemany('INSERT INTO os_security_lock VALUES (?)', [(1,), (2,)])
        db.executemany('INSERT INTO os_permission VALUES (?,?,?)', server.PERMISSION_ROWS)
        server.save_state(db, server.seed())
        db.commit()
        server.migrate_pc(db)
        self.assertEqual(db.execute('SELECT version FROM os_schema_version').fetchone()['version'], 2)
        dept_menu = db.execute("SELECT title,page_key FROM os_menu WHERE path='/system/departments'").fetchone()
        self.assertEqual((dept_menu['title'], dept_menu['page_key']), ('部门管理', 'departments'))
        self.assertIsNotNone(db.execute("SELECT id FROM os_department WHERE id=1").fetchone())
        self.assertIsNotNone(db.execute("SELECT code FROM os_permission WHERE code='departments:read'").fetchone())
        roles_menu = db.execute("SELECT title FROM os_menu WHERE path='/system/roles'").fetchone()['title']
        self.assertEqual(roles_menu, '角色管理')

    def test_pc_user_fields_and_department_name_bounds(self):
        state = dict(departments=[dict(id=1, name='默认部门', enabled=True)])
        fields = server.pc_user_fields(state, dict(phone='13800000000', gender='male', deptId=1, avatar='avatar-3'), {})
        self.assertEqual(fields['avatar'], 'avatar-3')
        with self.assertRaises(server.ApiError):
            server.pc_user_fields(state, dict(avatar='avatar-99'), {})
        long_name = '部' * 101
        body = dict(name=long_name, sortOrder=10, enabled=True)
        with self.assertRaises(server.ApiError):
            if not server.text(body.get('name'), 100):
                server.invalid()

    def test_disabled_role_not_granted_to_actor(self):
        state = dict(
            users=[dict(id=1, username='test', displayName='Test', email='test@example.test', enabled=True, roles=['reader'])],
            roles=[dict(code='reader', permissions=['users:read'], enabled=False, createdAt=server.now())],
        )
        self.assertEqual(server.actor_for(state, 1)['permissions'], [])

    def test_migrate_pc_idempotent(self):
        os.environ['MULTIENDSTACK_ADMIN_PASSWORD'] = 'Test-only-password-2026!'
        os.environ['MULTIENDSTACK_ADMIN_USERNAME'] = 'admin'
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        db.executescript(Path(__file__).resolve().parents[1].joinpath('schema.sql').read_text())
        db.execute('BEGIN IMMEDIATE')
        db.execute('INSERT INTO os_schema_version VALUES (1)')
        db.executemany('INSERT INTO os_security_lock VALUES (?)', [(1,), (2,)])
        db.executemany('INSERT INTO os_permission VALUES (?,?,?)', server.PERMISSION_ROWS)
        server.save_state(db, server.seed())
        db.commit()
        server.migrate_pc(db)
        server.migrate_pc(db)
        version = db.execute('SELECT version FROM os_schema_version').fetchone()['version']
        self.assertEqual(version, 2)

    def test_actor_reload_observes_role_revocation(self):
        state = dict(users=[dict(id=1, username='test', displayName='Test', email='test@example.test', enabled=True, roles=['reader'])], roles=[dict(code='reader', permissions=['users:read'])])
        self.assertEqual(server.actor_for(state, 1)['permissions'], ['users:read'])
        state['roles'][0]['permissions'] = []
        self.assertEqual(server.actor_for(state, 1)['permissions'], [])
        state['users'][0]['enabled'] = False
        self.assertIsNone(server.actor_for(state, 1))

    def test_user_boolean_and_role_validation(self):
        value = dict(username='valid_user', displayName='Valid', email='valid@example.test', roles=['viewer'], enabled=True)
        server.validate_user(value)
        for override in [dict(enabled='false'), dict(roles=[]), dict(username='../invalid')]:
            with self.assertRaises(server.ApiError):
                server.validate_user({**value, **override})

    def test_menu_reserved_routes_and_unknown_components(self):
        value = dict(parentId=None, path='/valid', title='Valid', icon='file', permission=None, sortOrder=10, visible=True, pageKey='generic')
        server.validate_menu(value)
        for override in [dict(path='/api/secret'), dict(path='/profile'), dict(pageKey='dynamic_code'), dict(parentId=True)]:
            with self.assertRaises(server.ApiError):
                server.validate_menu({**value, **override})


if __name__ == '__main__':
    unittest.main()