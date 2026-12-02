import { createHttpClient, HttpError, type HttpClient } from './http.js';

export interface ServerEvent { event: string; data: string; id?: string; retry?: number }
export interface EventStreamOptions {
  client?: HttpClient;
  headers?: HeadersInit;
  signal?: AbortSignal;
  lastEventId?: string;
  maxEventBytes?: number;
  onEvent: (event: ServerEvent) => void;
  onError?: (error: unknown) => void;
}
export interface EventStream { close(): void; closed: Promise<void> }

/** Fetch-based SSE supports authorization headers and explicit cancellation. No implicit retries. */
export function openEventStream(url: string, options: EventStreamOptions): EventStream {
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
  const closed = (async () => {
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let body: ReadableStream<Uint8Array> | null = null;
    try {
      const headers = new Headers(options.headers);
      headers.set('accept', 'text/event-stream');
      if (options.lastEventId) headers.set('last-event-id', options.lastEventId);
      const response = await (options.client ?? createHttpClient()).raw(url, { headers, signal, timeoutMs: 0 });
      body = response.body;
      if (!response.headers.get('content-type')?.includes('text/event-stream') || !response.body) throw new HttpError('Expected an event stream', response.status, 'PARSE');
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let event: ServerEvent = { event: 'message', data: '' };
      let data: string[] = [];
      let bytes = 0;
      let lastId = '';
      const line = (value: string) => {
        if (signal.aborted) return;
        if (!value) {
          if (data.length) options.onEvent({ ...event, data: data.join('\n'), ...(lastId ? { id: lastId } : {}) });
          event = { event: 'message', data: '' }; data = []; bytes = 0; return;
        }
        if (value.startsWith(':')) return;
        const colon = value.indexOf(':');
        const field = colon < 0 ? value : value.slice(0, colon);
        let content = colon < 0 ? '' : value.slice(colon + 1);
        if (content.startsWith(' ')) content = content.slice(1);
        if (field === 'data') data.push(content);
        else if (field === 'event') event.event = content || 'message';
        else if (field === 'id' && !content.includes('\0')) lastId = content;
        else if (field === 'retry' && /^\d+$/.test(content)) event.retry = Number(content);
        bytes += new TextEncoder().encode(value).length;
        if (bytes > (options.maxEventBytes ?? 1024 * 1024)) throw new HttpError('Event exceeds size limit', 0, 'PARSE');
      };
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) { buffer += decoder.decode(); if (buffer.endsWith('\r')) { line(buffer.slice(0, -1)); } break; }
        buffer += decoder.decode(chunk.value, { stream: true });
        while (!signal.aborted) {
          const index = buffer.search(/[\r\n]/);
          if (index < 0 || (buffer[index] === '\r' && index === buffer.length - 1)) break;
          const delimiter = buffer[index] === '\r' && buffer[index + 1] === '\n' ? 2 : 1;
          line(buffer.slice(0, index)); buffer = buffer.slice(index + delimiter);
        }
        if (signal.aborted) break;
        if (new TextEncoder().encode(buffer).length > (options.maxEventBytes ?? 1024 * 1024)) throw new HttpError('Event exceeds size limit', 0, 'PARSE');
      }
      // SSE dispatch requires a blank line. Incomplete trailing frames are discarded.
    } catch (error) { if (!signal.aborted) { options.onError?.(error); throw error; } }
    finally { controller.abort(); if (reader) { await reader.cancel().catch(() => {}); reader.releaseLock(); } else await body?.cancel().catch(() => {}); }
  })();
  // Preserve rejection for awaiting callers while preventing an unhandled rejection before subscription.
  void closed.catch(() => {});
  return { close: () => controller.abort(), closed };
}

export type SocketState = 'connecting' | 'open' | 'closed' | 'error';
export interface SocketOptions {
  protocols?: string | string[];
  WebSocket?: typeof WebSocket;
  timeoutMs?: number;
  maxMessageBytes?: number;
  onMessage?: (event: MessageEvent) => void;
  onState?: (state: SocketState) => void;
  onError?: (error: unknown) => void;
}
export interface SocketConnection { readonly state: SocketState; ready: Promise<void>; send(data: string): void; close(code?: number, reason?: string): void }
export function connectWebSocket(url: string, options: SocketOptions = {}): SocketConnection {
  const address = new URL(url, globalThis.location?.href ?? 'http://localhost');
  if (address.protocol === 'http:') address.protocol = 'ws:';
  if (address.protocol === 'https:') address.protocol = 'wss:';
  if (!['ws:', 'wss:'].includes(address.protocol) || address.username || address.password) throw new HttpError('Invalid WebSocket URL', 0, 'CONFIG');
  const Socket = options.WebSocket ?? globalThis.WebSocket;
  if (!Socket) throw new HttpError('WebSocket is unavailable in this environment', 0, 'CONFIG');
  const socket = new Socket(address.href, options.protocols);
  let state: SocketState = 'connecting'; let closedByClient = false;
  const update = (value: SocketState) => { if (state !== value) { state = value; options.onState?.(value); } };
  let resolveReady!: () => void;
  let rejectReady!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  const timer = setTimeout(() => { const error = new HttpError('WebSocket connection timed out', 0, 'TIMEOUT'); rejectReady(error); update('error'); options.onError?.(error); socket.close(); }, options.timeoutMs ?? 15_000);
  socket.addEventListener('open', () => { clearTimeout(timer); if (closedByClient) return; update('open'); resolveReady(); });
  socket.addEventListener('message', event => {
    if (closedByClient) return;
    const size = typeof event.data === 'string' ? new TextEncoder().encode(event.data).length : event.data instanceof Blob ? event.data.size : event.data instanceof ArrayBuffer || ArrayBuffer.isView(event.data) ? event.data.byteLength : 0;
    if (size > (options.maxMessageBytes ?? 1024 * 1024)) { options.onError?.(new HttpError('WebSocket message exceeds size limit', 0, 'PARSE')); socket.close(1009, 'Message too large'); return; }
    options.onMessage?.(event);
  });
  socket.addEventListener('error', () => { clearTimeout(timer); if (closedByClient) return; const error = new HttpError('WebSocket connection failed', 0, 'NETWORK'); rejectReady(error); update('error'); options.onError?.(error); });
  socket.addEventListener('close', () => { clearTimeout(timer); rejectReady(new HttpError('WebSocket closed before connection', 0, 'CANCELLED')); update('closed'); });
  void ready.catch(() => {});
  return {
    get state() { return state; }, ready,
    send(data) { if (state !== 'open') throw new HttpError('WebSocket is not connected', 0, 'CONFIG'); socket.send(data); },
    close(code = 1000, reason = 'Client closed') { if (closedByClient) return; closedByClient = true; clearTimeout(timer); update('closed'); rejectReady(new HttpError('WebSocket cancelled', 0, 'CANCELLED')); socket.close(code, reason); },
  };
}
