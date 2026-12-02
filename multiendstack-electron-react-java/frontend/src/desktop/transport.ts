import axios, { type AxiosAdapter } from 'axios';
export interface NativeRequest {
  path: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

export interface NativeResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface DesktopDiagnostics {
  appName: string;
  appVersion: string;
  platform: string;
  backendUrl: string;
  userDataDir: string;
  configDir: string;
  desktopTarget: string;
}

export interface LogPackResult {
  path: string;
  bytes: number;
}

export interface LocalDraft {
  id: string;
  entity: string;
  payloadJson: string;
  updatedAt: string;
  syncStatus: string;
}

export interface MultiEndStackDesktopBridge {
  request(input: NativeRequest): Promise<NativeResponse>;
  diagnostics?: () => Promise<DesktopDiagnostics>;
  logPack?: (input?: { destinationPath?: string }) => Promise<LogPackResult>;
  draftsList?: () => Promise<{ items: LocalDraft[] }>;
  draftsSave?: (
    input: Partial<LocalDraft> & { entity: string; payloadJson: string },
  ) => Promise<LocalDraft>;
  draftsDelete?: (input: { id: string }) => Promise<{ ok: boolean }>;
}

declare global {
  interface Window {
    multiendstackDesktop?: MultiEndStackDesktopBridge;
  }
}

export const desktopFetch: typeof fetch = async (input, init = {}) => {
  if (!window.multiendstackDesktop) throw new Error('Open this project with desktop:dev or desktop:start');
  const url = new URL(
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    'http://multiendstack.desktop',
  );
  if (url.origin !== 'http://multiendstack.desktop') throw new Error('Untrusted API origin');
  init.signal?.throwIfAborted();
  if (init.body != null && typeof init.body !== 'string') {
    throw new Error('Desktop admin transport accepts JSON/text bodies');
  }
  const result = await window.multiendstackDesktop.request({
    path: url.pathname + url.search,
    method: init.method || 'GET',
    headers: Object.fromEntries(new Headers(init.headers).entries()),
    body: (init.body as string | undefined) ?? null,
  });
  init.signal?.throwIfAborted();
  return new Response(
    [204, 205, 304].includes(result.status) || init.method === 'HEAD' ? null : result.body,
    { status: result.status, headers: result.headers },
  );
};

/** Axios adapter over desktopFetch — single IPC/transport entry for admin /api. */
export const desktopAxiosAdapter: AxiosAdapter = async (config) => {
  const method = (config.method ?? 'GET').toUpperCase();
  const headerSource =
    typeof config.headers?.toJSON === 'function'
      ? config.headers.toJSON()
      : ((config.headers ?? {}) as Record<string, unknown>);
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(headerSource)) {
    if (value == null || String(key).startsWith('_')) continue;
    headers[key] = Array.isArray(value) ? value.map(String).join(', ') : String(value);
  }
  const body =
    config.data === undefined || config.data === null
      ? undefined
      : typeof config.data === 'string'
        ? config.data
        : JSON.stringify(config.data);
  const signal =
    config.signal && typeof (config.signal as AbortSignal).throwIfAborted === 'function'
      ? (config.signal as AbortSignal)
      : undefined;
  const response = await desktopFetch(
    axios.getUri({ ...config, baseURL: config.baseURL || 'http://multiendstack.desktop' }),
    { method, headers, body, signal },
  );
  const text = [204, 205, 304].includes(response.status) || method === 'HEAD' ? '' : await response.text();
  let data: unknown;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return {
    data,
    status: response.status,
    statusText: response.statusText,
    headers: Object.fromEntries(response.headers.entries()),
    config,
    request: {},
  };
};
