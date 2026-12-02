export * from './http.js';
export * from './session.js';
export * from './realtime.js';
import { createHttpClient, type HttpOptions, type HttpError } from './http.js';
import { createSessionStore, type SessionStore } from './session.js';
import { openEventStream, connectWebSocket, type EventStreamOptions, type SocketOptions } from './realtime.js';

export interface RuntimeOptions { http?: HttpOptions; session?: SessionStore; onError?: (error: unknown) => void }
export function createRuntime(options: RuntimeOptions = {}) {
  const session = options.session ?? createSessionStore();
  const listeners = new Set<(error: unknown) => void>();
  const disposers = new Set<() => void>();
  const reportError = (error: unknown) => { options.onError?.(error); for (const listener of listeners) listener(error); };
  const http = createHttpClient({ ...options.http, session, onError(error: HttpError) { options.http?.onError?.(error); reportError(error); } });
  return {
    http, session, reportError,
    onError(listener: (error: unknown) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    events(url: string, settings: Omit<EventStreamOptions, 'client'>) {
      const stream = openEventStream(url, { ...settings, client: http, onError(error) { settings.onError?.(error); reportError(error); } });
      const dispose = () => { stream.close(); disposers.delete(dispose); };
      disposers.add(dispose); void stream.closed.finally(() => disposers.delete(dispose)).catch(() => {});
      return { ...stream, close: dispose };
    },
    socket(url: string, settings: SocketOptions = {}) {
      const connection = connectWebSocket(url, { ...settings, onError(error) { settings.onError?.(error); reportError(error); } });
      const dispose = () => { connection.close(); disposers.delete(dispose); };
      disposers.add(dispose);
      return { get state() { return connection.state; }, ready: connection.ready, send: connection.send, close: dispose };
    },
    destroy() { for (const dispose of [...disposers]) dispose(); listeners.clear(); session.clear(); },
  };
}
export type MultiEndStackRuntime = ReturnType<typeof createRuntime>;
