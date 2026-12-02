function validateBackend(value) {
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && local)) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('MULTIENDSTACK_BACKEND_URL must be an HTTPS origin or loopback HTTP origin');
  return url;
}
function validateRequest(input) {
  if (!input || typeof input.path !== 'string' || !/^\/api\//.test(input.path) || /[\\\s\u0000-\u001f\u007f]/.test(input.path) || /%2f|%5c|%2e/i.test(input.path.split('?')[0])) throw new Error('Only canonical /api/ paths are allowed');
  const normalized = new URL(input.path, 'https://multiendstack.invalid');
  if (!normalized.pathname.startsWith('/api/') || normalized.hash) throw new Error('Invalid API path');
  if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(input.method)) throw new Error('Invalid HTTP method');
  const headers = {};
  for (const [key, value] of Object.entries(input.headers || {})) {
    if (!['accept', 'content-type', 'x-csrf-token', 'authorization'].includes(key.toLowerCase()) || typeof value !== 'string' || /[\r\n]/.test(value)) throw new Error('Invalid API header');
    headers[key] = value;
  }
  if (input.body != null && (typeof input.body !== 'string' || Buffer.byteLength(input.body) > 2_097_152)) throw new Error('Invalid API body');
  if (['GET', 'HEAD'].includes(input.method) && input.body != null) throw new Error('Body is not allowed for this method');
  return { path: normalized.pathname + normalized.search, method: input.method, headers, body: input.body };
}
module.exports = { validateBackend, validateRequest };
