import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { axiosClientOptions, resolveBaseURL } from './client-options';

export { resolveBaseURL };

export type ErrorCode = 'HTTP' | 'NETWORK' | 'TIMEOUT' | 'CANCELLED' | 'PARSE' | 'CONFIG';

export class HttpError extends Error {
  constructor(
    message: string,
    public readonly status = 0,
    public readonly code: ErrorCode = 'HTTP',
    public readonly details?: unknown,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'HttpError';
  }
}

const CSRF_HEADER = 'X-CSRF-TOKEN';

let csrfToken = '';
let csrfRefreshInFlight: Promise<string> | null = null;
let unauthorizedHandler: (() => void) | undefined;

export function getCsrfToken(): string {
  return csrfToken;
}

export function setCsrfToken(token: string): void {
  csrfToken = token;
}

export function clearCsrfToken(): void {
  csrfToken = '';
}

export function onUnauthorized(listener: () => void): void {
  unauthorizedHandler = listener;
}

export function notifyUnauthorized(): void {
  unauthorizedHandler?.();
}

export function isCsrfRejection(status: number, message: string): boolean {
  return status === 403 && /凭据|csrf|刷新重试/i.test(message);
}

const service: AxiosInstance = axios.create(axiosClientOptions);

service.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const method = (config.method ?? 'get').toUpperCase();
  if (csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    config.headers.set(CSRF_HEADER, csrfToken);
  }
  return config;
});

service.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: unknown) => {
    if (axios.isCancel(error)) {
      return Promise.reject(new HttpError('Request cancelled', 0, 'CANCELLED', undefined, { cause: error }));
    }
    if (!axios.isAxiosError(error)) {
      return Promise.reject(
        error instanceof HttpError
          ? error
          : new HttpError('Unable to reach server', 0, 'NETWORK', undefined, { cause: error }),
      );
    }
    if (error.code === 'ECONNABORTED' || error.message?.toLowerCase().includes('timeout')) {
      return Promise.reject(new HttpError('Request timed out', 0, 'TIMEOUT', undefined, { cause: error }));
    }
    if (!error.response) {
      return Promise.reject(new HttpError('Unable to reach server', 0, 'NETWORK', undefined, { cause: error }));
    }
    const status = error.response.status;
    const config = error.config as (InternalAxiosRequestConfig & { __csrfRetried?: boolean }) | undefined;
    const body = error.response.data as { message?: unknown; code?: unknown } | undefined;
    const message = typeof body?.message === 'string' ? body.message : '';
    const looksLikeCsrf = (status === 403 && !message) || isCsrfRejection(status, message);
    // Stale tab / backend restart: refresh CSRF once and retry the write.
    if (
      looksLikeCsrf &&
      config &&
      !config.__csrfRetried &&
      !['get', 'head', 'options'].includes((config.method ?? 'get').toLowerCase())
    ) {
      try {
        csrfRefreshInFlight ??= service
          .get<{ token: string }>('/api/auth/csrf')
          .then((res) => res.data?.token ?? '')
          .finally(() => { csrfRefreshInFlight = null; });
        const token = await csrfRefreshInFlight;
        if (token) {
          csrfToken = token;
          config.__csrfRetried = true;
          config.headers.set(CSRF_HEADER, token);
          return service.request(config);
        }
      } catch {
        /* fall through to original 403 */
      }
    }
    if (status === 401) {
      notifyUnauthorized();
    }
    return Promise.reject(
      new HttpError(`HTTP request failed (${status})`, status, 'HTTP', error.response.data, { cause: error }),
    );
  },
);

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await service.request<T>(config);
  if (response.status === 204) {
    return undefined as T;
  }
  return response.data as T;
}

export const http = {
  get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return request<T>({ ...config, url, method: 'GET' });
  },
  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return request<T>({ ...config, url, method: 'POST', data });
  },
  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return request<T>({ ...config, url, method: 'PUT', data });
  },
  patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return request<T>({ ...config, url, method: 'PATCH', data });
  },
  delete<T = void>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return request<T>({ ...config, url, method: 'DELETE' });
  },
};

export default service;
