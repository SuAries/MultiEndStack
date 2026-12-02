"""Password hashing and verification."""
from apps.adminapi.runtime.errors import invalid
import hashlib
import hmac
import secrets

def password_hash(value):
    if not isinstance(value, str) or len(value) < 6 or len(value.encode()) > 72:
        invalid('密码至少 6 个字符，UTF-8 编码最多 72 字节')
    salt = secrets.token_hex(32)
    digest = hashlib.pbkdf2_hmac('sha256', value.encode(), salt.encode(), 600000).hex()
    return f'pbkdf2-sha256$600000${salt}${digest}'


def matches(value, encoded):
    try:
        algorithm, rounds, salt, digest = encoded.split('$')
        if algorithm != 'pbkdf2-sha256' or int(rounds) != 600000:
            return False
        actual = hashlib.pbkdf2_hmac('sha256', value.encode(), salt.encode(), 600000).hex()
        return hmac.compare_digest(actual, digest)
    except (ValueError, TypeError, AttributeError):
        return False


DUMMY_HASH = f"pbkdf2-sha256$600000${'0' * 64}${'0' * 64}"
