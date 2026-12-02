"""HTTP API error helpers."""
import re
from datetime import datetime, timezone


class ApiError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code


def fail(status, code, message):
    raise ApiError(status, code, message)


def invalid(message='请检查表单内容'):
    fail(400, 'VALIDATION', message)


def missing():
    fail(404, 'NOT_FOUND', '记录不存在')


def forbidden():
    fail(403, 'FORBIDDEN', '不能授予超出自身范围的权限')


def conflict():
    fail(409, 'CONFLICT', '账号、角色或路径已存在，或该记录仍被引用')


def text(value, maximum, pattern=None):
    return isinstance(value, str) and bool(value.strip()) and len(value) <= maximum and (pattern is None or re.fullmatch(pattern, value) is not None)


def email(value):
    return text(value, 160, r'[^\s@]+@[^\s@]+\.[^\s@]+')


def username_ok(value):
    return text(value, 64, r'[a-zA-Z][a-zA-Z0-9_.-]{2,63}')


def now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')

