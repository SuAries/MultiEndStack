/** Password hashing and timing-safe checks. */
import { createHash, randomBytes, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
import { invalid } from './errors.mjs';

const token = () => randomBytes(32).toString('hex');

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function sessionHandle(sid) {
  return createHash('sha256').update(`session-handle:${sid}`).digest('hex').slice(0, 32);
}

function passwordHash(value) {
  if (typeof value !== 'string' || [...value].length < 6 || Buffer.byteLength(value) > 72) invalid('密码至少 6 个字符，UTF-8 编码最多 72 字节');
  const salt = token();
  return `pbkdf2-sha256$600000$${salt}$${pbkdf2Sync(value, salt, 600000, 32, 'sha256').toString('hex')}`;
}

function matches(value, hash) {
  if (typeof value !== 'string' || typeof hash !== 'string') return false;
  const parts = hash.split('$');
  if (parts.length !== 4) return false;
  const [algorithm, iterations, salt, expected] = parts;
  if (algorithm !== 'pbkdf2-sha256' || iterations !== '600000' || !salt || !/^[a-f0-9]{64}$/i.test(expected)) return false;
  try {
    const expectedBuf = Buffer.from(expected, 'hex');
    if (expectedBuf.length !== 32) return false;
    const actual = pbkdf2Sync(value, salt, 600000, 32, 'sha256');
    return timingSafeEqual(actual, expectedBuf);
  } catch {
    return false;
  }
}

// Same work factor for unknown accounts. Never save or log a submitted password.
const dummyHash = `pbkdf2-sha256$600000$${'0'.repeat(64)}$${'0'.repeat(64)}`;

export { token, safeEqual, sessionHandle, passwordHash, matches, dummyHash };
