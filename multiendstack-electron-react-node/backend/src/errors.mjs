/** API error types and validators. */
import { CODES, PAGES, ICONS } from './config.mjs';
class ApiError extends Error {
  constructor(status, code, message) { super(message); Object.assign(this, { status, code }); }
}
const fail = (status, code, message) => { throw new ApiError(status, code, message); };
const invalid = (message = '请检查表单内容') => fail(400, 'VALIDATION', message);
const missing = () => fail(404, 'NOT_FOUND', '记录不存在');
const forbidden = () => fail(403, 'FORBIDDEN', '不能授予超出自身范围的权限');
const conflict = () => fail(409, 'CONFLICT', '账号、角色或路径已存在，或该记录仍被引用');
const text = (v, max, pattern) => typeof v === 'string' && v.trim().length > 0 && [...v].length <= max && (!pattern || pattern.test(v));
const email = v => text(v, 160, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
const usernameOK = v => text(v, 64, /^[a-zA-Z][a-zA-Z0-9_.-]{2,63}$/);
const now = () => new Date().toISOString();

export { ApiError, fail, invalid, missing, forbidden, conflict, text, email, usernameOK, now };
