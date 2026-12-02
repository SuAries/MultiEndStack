"""HTTP server wiring for the Django-backed admin API runtime."""
import copy
import json
import mimetypes
import os
import re
import signal
import sqlite3
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from apps.adminapi.runtime.config import PERMISSION_ROWS
from apps.adminapi.runtime.db import ensure_ai_tables, load_state, migrate_pc, save_state, seed
from apps.adminapi.runtime.errors import ApiError, fail, invalid
from apps.adminapi.runtime.handlers import dispatch
from apps.adminapi.runtime.log import error as log_error, info as log_info

BACKEND_ROOT = Path(__file__).resolve().parents[3]


class BoundedHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    def get_request(self):
        connection, address = super().get_request()
        connection.settimeout(10)
        return connection, address


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.0'

    def log_message(self, format_string, *args):
        pass

    def handle_request(self):
        self.connection.settimeout(30)
        self.cookie = None
        parsed = urlsplit(self.path)
        if not parsed.path.startswith('/api/') and parsed.path != '/api':
            self.serve_static(parsed.path)
            return
        if self.command in {'GET', 'HEAD'} and parsed.path == '/api/health':
            self.respond(200, dict(status='UP'))
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if length < 0 or length > 1048576:
                fail(413, 'PAYLOAD_TOO_LARGE', '请求内容过大')
            if self.headers.get('Transfer-Encoding'):
                invalid('不支持该请求编码')
            try:
                body = json.loads(self.rfile.read(length)) if length else {}
            except (ValueError, UnicodeDecodeError):
                invalid('请求 JSON 无效')
            # AI chat may wait on upstream models for several minutes.
            self.connection.settimeout(200)
            if not isinstance(body, dict):
                invalid()
            db = self.server.db
            with self.server.db_lock:
                db.execute('BEGIN IMMEDIATE')
                try:
                    state = load_state(db)
                    before = copy.deepcopy(state)
                    try:
                        status, value = dispatch(state, self, parsed, body)
                    except ApiError:
                        failed = copy.deepcopy(before)
                        failed['attempts'], failed['sessions'] = state['attempts'], state['sessions']
                        save_state(db, failed, before)
                        db.commit()
                        raise
                    save_state(db, state, before)
                    db.commit()
                except Exception:
                    db.rollback()
                    raise
            if callable(value):
                self.respond_sse(value)
            else:
                self.respond(status, value)
        except ApiError as error:
            self.respond(error.status, dict(code=error.code, message=str(error)))
        except (ValueError, OverflowError):
            self.respond(400, dict(code='VALIDATION', message='请求内容无效'))
        except sqlite3.IntegrityError:
            self.respond(409, dict(code='CONFLICT', message='账号、角色或路径已存在，或该记录仍被引用'))
        except Exception as error:
            log_error(f'服务内部异常：{type(error).__name__}')
            self.respond(500, dict(code='INTERNAL', message='服务暂时不可用，请稍后重试'))

    def respond(self, status, value=None, content_type='application/json; charset=utf-8', raw=None):
        payload = raw if raw is not None else json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode() if value is not None else b''
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
        if self.cookie is not None:
            self.send_header('Set-Cookie', self.cookie)
        self.end_headers()
        if self.command != 'HEAD' and payload:
            self.wfile.write(payload)

    def respond_sse(self, stream_fn):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if self.cookie is not None:
            self.send_header('Set-Cookie', self.cookie)
        self.end_headers()
        if self.command == 'HEAD':
            return

        def write_event(payload):
            chunk = f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode('utf-8')
            self.wfile.write(chunk)
            self.wfile.flush()

        stream_fn(write_event)

    def serve_static(self, pathname):
        try:
            decoded = unquote(pathname, errors='strict')
            if self.command not in {'GET', 'HEAD'} or '\x00' in decoded or '\\' in decoded or '..' in decoded.split('/') or decoded == '/api' or decoded.startswith('/api/'):
                self.respond(404)
                return
            root = self.server.static_dir.resolve(strict=True)
            candidate = root.joinpath(decoded.lstrip('/'))
            if not candidate.is_file():
                if Path(decoded).suffix or decoded.startswith('/assets/'):
                    self.respond(404)
                    return
                candidate = root / 'index.html'
            candidate = candidate.resolve(strict=True)
            if not candidate.is_relative_to(root) or not candidate.is_file():
                self.respond(404)
                return
            mime = {'.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8'}.get(candidate.suffix, mimetypes.guess_type(candidate)[0] or 'application/octet-stream')
            self.respond(200, content_type=mime, raw=candidate.read_bytes())
        except (OSError, UnicodeError, ValueError):
            self.respond(404)

    do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = do_OPTIONS = do_PATCH = handle_request


def main():
    db_file = os.environ.get('MULTIENDSTACK_DB_URL') or os.environ.get('MULTIENDSTACK_DB_FILE') or 'data/multiendstack-django.sqlite'
    if db_file.startswith('sqlite:'):
        db_file = db_file[7:]
        if db_file.startswith('//'):
            db_file = db_file[2:]
    elif re.match(r'^[a-z][a-z0-9+.-]*:', db_file, re.I):
        raise RuntimeError('Only SQLite URLs are supported; see docs/backend-variants.md')
    if db_file != ':memory:':
        Path(db_file).resolve().parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    db = sqlite3.connect(db_file, timeout=10, isolation_level=None, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA journal_mode=WAL')
    db.executescript((BACKEND_ROOT / 'schema.sql').read_text())
    db.execute('BEGIN IMMEDIATE')
    try:
        version = db.execute('SELECT version FROM os_schema_version').fetchone()
        if version is None:
            db.execute('INSERT INTO os_schema_version VALUES (1)')
            db.executemany('INSERT INTO os_security_lock VALUES (?)', [(1,), (2,)])
            db.executemany('INSERT INTO os_permission VALUES (?,?,?)', PERMISSION_ROWS)
            save_state(db, seed())
        elif version['version'] not in {1, 2}:
            raise RuntimeError('Unsupported database schema version')
        db.commit()
    except Exception:
        db.rollback()
        raise
    migrate_pc(db)
    ensure_ai_tables(db)
    for row in PERMISSION_ROWS:
        db.execute('INSERT OR IGNORE INTO os_permission VALUES (?,?,?)', row)
    port = int(os.environ.get('MULTIENDSTACK_BACKEND_PORT') or os.environ.get('SERVER_PORT') or 8088)
    server = BoundedHTTPServer((os.environ.get('MULTIENDSTACK_BIND_ADDRESS', '127.0.0.1'), port), Handler)
    server.timeout = 30
    server.db = db
    server.db_lock = threading.Lock()
    server.static_dir = Path(os.environ.get('MULTIENDSTACK_STATIC_DIR') or BACKEND_ROOT / 'static')
    host = os.environ.get('MULTIENDSTACK_BIND_ADDRESS', '127.0.0.1')
    log_info(f'服务已就绪 · http://{"127.0.0.1" if host in {"0.0.0.0", "::"} else host}:{port}/')

    def stop(_signal, _frame):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        db.close()