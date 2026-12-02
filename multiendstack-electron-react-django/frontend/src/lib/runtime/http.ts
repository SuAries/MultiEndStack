import type { SessionStore } from './session.js';

export type ErrorCode = 'HTTP' | 'NETWORK' | 'TIMEOUT' | 'CANCELLED' | 'PARSE' | 'CONFIG' | 'UPLOAD';
export class HttpError extends Error {
  constructor(message: string, public readonly status = 0, public readonly code: ErrorCode = 'HTTP', public readonly details?: unknown, options?: ErrorOptions) {
    super(message, options); this.name = 'HttpError';
  }
}
export interface RequestOptions extends Omit<RequestInit, 'body' | 'signal'> {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  responseType?: 'json' | 'text' | 'blob' | 'void';
}
export interface HttpOptions {
  baseUrl?: string;
  timeoutMs?: number;
  credentials?: RequestCredentials;
  headers?: HeadersInit;
  fetch?: typeof globalThis.fetch;
  session?: SessionStore;
  csrfToken?: () => string | undefined;
  csrfHeader?: string;
  onUnauthorized?: () => void;
  onError?: (error: HttpError) => void;
}
export interface UploadOptions extends Omit<RequestOptions, 'body' | 'method'> {
  fieldName?: string;
  filename?: string;
  maxBytes?: number;
  accept?: readonly string[];
  fields?: Record<string, string>;
}
export interface HttpClient {
  raw(path: string, options?: RequestOptions): Promise<Response>;
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  get<T>(path: string, options?: RequestOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  delete<T = void>(path: string, options?: RequestOptions): Promise<T>;
  upload<T>(path: string, file: Blob, options?: UploadOptions): Promise<T>;
}

export function createHttpClient(options: HttpOptions = {}): HttpClient {
  const transport = options.fetch ?? ((...args) => globalThis.fetch(...args));
  const base = options.baseUrl ?? '';
  const unsafe = (value: string) => [...value].some(character => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127 || character === '\\') || value.startsWith('//');
  if (unsafe(base)) throw new HttpError('Invalid HTTP base URL', 0, 'CONFIG');
  const browserOrigin = globalThis.location?.origin;
  const baseAddress = new URL(base || '/', browserOrigin ?? 'http://multiendstack.invalid');
  if (!['http:', 'https:'].includes(baseAddress.protocol) || baseAddress.username || baseAddress.password || baseAddress.search || baseAddress.hash) throw new HttpError('Invalid HTTP base URL', 0, 'CONFIG');
  const trustedOrigin = /^[a-z]+:/i.test(base) ? baseAddress.origin : browserOrigin;
  const report = (error: HttpError) => { if (error.code !== 'CANCELLED') options.onError?.(error); return error; };
  const resolveUrl = (path: string, sensitive: boolean) => {
    if (unsafe(path)) throw new HttpError('Invalid request URL', 0, 'CONFIG');
    const absolute = /^[a-z][a-z\d+.-]*:/i.test(path);
    const value = absolute ? path : base ? `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}` : path;
    const target = new URL(value, browserOrigin ?? 'http://multiendstack.invalid');
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) throw new HttpError('Invalid request URL', 0, 'CONFIG');
    if (sensitive && absolute && (!trustedOrigin || target.origin !== trustedOrigin)) throw new HttpError('Authenticated requests must remain on the configured origin', 0, 'CONFIG');
    return absolute || /^[a-z]+:/i.test(base) ? target.href : value;
  };
  // A single deadline owns both transport and buffered body consumption. raw() intentionally
  // hands stream ownership to the caller, whose signal must cover the stream's lifetime.
  const perform = async <T>(path: string, request: RequestOptions, consume: (response: Response) => Promise<T>): Promise<T> => {
    const timeoutMs = request.timeoutMs ?? options.timeoutMs ?? 15_000;
    if (!Number.isFinite(timeoutMs) || timeoutMs < 0) throw report(new HttpError('Invalid request timeout', 0, 'CONFIG'));
    const controller = new AbortController();
    const timer = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
    const signal = request.signal ? AbortSignal.any([request.signal, controller.signal]) : controller.signal;
    let rejectAbort!: (cause: unknown) => void;
    const interrupted = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
    void interrupted.catch(() => {});
    const onAbort = () => rejectAbort(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    // The race attaches a rejection handler before inspecting a pre-aborted signal.
    const race = <R>(operation: Promise<R>) => Promise.race([operation, interrupted]);
    let response: Response | undefined;
    try {
      const headers = new Headers(options.headers);
      new Headers(request.headers).forEach((value, key) => headers.set(key, value));
      const token = options.session?.getToken();
      if (token && !headers.has('authorization')) headers.set('authorization', `Bearer ${token}`);
      const method = (request.method ?? 'GET').toUpperCase();
      const csrf = !['GET', 'HEAD', 'OPTIONS'].includes(method) ? options.csrfToken?.() : undefined;
      if (csrf) headers.set(options.csrfHeader ?? 'X-XSRF-TOKEN', csrf);
      const credentials = request.credentials ?? options.credentials ?? 'same-origin';
      const sensitive = headers.has('authorization') || headers.has('cookie') || headers.has(options.csrfHeader ?? 'X-XSRF-TOKEN') || !!csrf || credentials === 'include';
      const url = resolveUrl(path, sensitive);
      let body: BodyInit | undefined;
      if (request.body !== undefined) {
        if (request.body instanceof FormData) { body = request.body; headers.delete('content-type'); }
        else if (request.body instanceof Blob || request.body instanceof URLSearchParams || typeof request.body === 'string' || request.body instanceof ArrayBuffer || ArrayBuffer.isView(request.body)) body = request.body as BodyInit;
        else { try { body = JSON.stringify(request.body); } catch (cause) { throw new HttpError('Request body is not serializable', 0, 'CONFIG', undefined, { cause }); } if (!headers.has('content-type')) headers.set('content-type', 'application/json'); }
      }
      const { timeoutMs: _timeout, responseType: _responseType, body: _body, ...init } = request;
      if (signal.aborted) throw signal.reason;
      response = await race(transport(url, { ...init, method, body, headers, signal, credentials, redirect: sensitive ? 'error' : request.redirect }));
      if (!response.ok) {
        if (response.status === 401) { options.session?.clear(); options.onUnauthorized?.(); }
        let details: unknown;
        try { details = await race(response.json()); } catch (cause) { if (signal.aborted) throw cause; }
        throw new HttpError(`HTTP request failed (${response.status})`, response.status, 'HTTP', details);
      }
      return await race(consume(response));
    } catch (cause) {
      if (signal.aborted) void response?.body?.cancel().catch(() => {});
      const error = request.signal?.aborted ? new HttpError('Request cancelled', 0, 'CANCELLED', undefined, { cause }) : controller.signal.aborted ? new HttpError('Request timed out', 0, 'TIMEOUT', undefined, { cause }) : cause instanceof HttpError ? cause : new HttpError('Unable to reach server', 0, 'NETWORK', undefined, { cause });
      throw report(error);
    } finally { if (timer) clearTimeout(timer); signal.removeEventListener('abort', onAbort); }
  };
  const raw: HttpClient['raw'] = (path, init = {}) => perform(path, init, async response => response);
  const request: HttpClient['request'] = <T>(path: string, init: RequestOptions = {}): Promise<T> => perform(path, init, async response => {
    if (response.status === 204 || init.responseType === 'void' || init.method?.toUpperCase() === 'HEAD') { await response.body?.cancel(); return undefined as T; }
    try {
      if (init.responseType === 'text') return await response.text() as T;
      if (init.responseType === 'blob') return await response.blob() as T;
      return await response.json() as T;
    } catch (cause) { throw new HttpError('Server returned unreadable data', response.status, 'PARSE', undefined, { cause }); }
  });
  return {
    raw, request,
    get: (path, init) => request(path, { ...init, method: 'GET' }),
    post: (path, body, init) => request(path, { ...init, method: 'POST', body }),
    put: (path, body, init) => request(path, { ...init, method: 'PUT', body }),
    patch: (path, body, init) => request(path, { ...init, method: 'PATCH', body }),
    delete: (path, init) => request(path, { ...init, method: 'DELETE' }),
    async upload(path, file, init = {}) {
      if (file.size > (init.maxBytes ?? 10 * 1024 * 1024)) throw report(new HttpError('File exceeds upload size limit', 0, 'UPLOAD'));
      if (init.accept?.length && !init.accept.includes(file.type)) throw report(new HttpError('File type is not allowed', 0, 'UPLOAD'));
      const body = new FormData();
      body.append(init.fieldName ?? 'file', file, init.filename ?? (file instanceof File ? file.name : 'upload'));
      for (const [name, value] of Object.entries(init.fields ?? {})) body.append(name, value);
      const { fieldName: _field, filename: _name, maxBytes: _size, accept: _accept, fields: _fields, ...rest } = init;
      return request(path, { ...rest, method: 'POST', body });
    },
  };
}

export function getErrorMessage(error: unknown): string {
  if (!(error instanceof HttpError)) return error instanceof Error ? error.message : '请求失败，请稍后重试。';
  if (error.code === 'NETWORK') return '无法连接服务器，请检查网络后重试。';
  if (error.code === 'TIMEOUT') return '请求超时，请稍后重试。';
  if (error.code === 'CANCELLED') return '请求已取消。';
  if (error.code === 'UPLOAD') return '文件不符合上传要求，请检查类型和大小。';
  if (error.code === 'PARSE') return '服务器返回的数据无法读取，请刷新后重试。';
  if (error.status === 400) return '输入信息无效，请检查后重试。';
  if (error.status === 401) return '会话已过期，请重新登录。';
  if (error.status === 403) return '当前账号没有执行此操作的权限。';
  if (error.status === 404) return '请求的资源已不存在，请刷新后重试。';
  return '请求失败，请稍后重试。';
}
