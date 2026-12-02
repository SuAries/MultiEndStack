import { Component, createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ErrorInfo, type ReactNode } from 'react';
import { HttpError, type MultiEndStackRuntime, type UploadOptions } from '../runtime/index';
export { createRuntime, getErrorMessage } from '../runtime/index';
export type { MultiEndStackRuntime } from '../runtime/index';

const RuntimeContext = createContext<MultiEndStackRuntime | null>(null);
export function MultiEndStackProvider({ runtime, children }: { runtime: MultiEndStackRuntime; children: ReactNode }) {
  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>;
}
export function useMultiEndStack(): MultiEndStackRuntime {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error('Wrap this component in MultiEndStackProvider');
  return runtime;
}
export function useSession() {
  const { session } = useMultiEndStack();
  return useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
}
export function usePermission(permission: string | readonly string[], mode: 'all' | 'any' = 'all') {
  const runtime = useMultiEndStack(); useSession(); return runtime.session.can(permission, mode);
}
export function useAsyncTask<T>() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const controller = useRef<AbortController | undefined>(undefined);
  const running = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);
  const run = useCallback(async (action: (signal: AbortSignal) => Promise<T>) => {
    if (running.current) return undefined;
    const current = new AbortController(); controller.current = current;
    running.current = true; setPending(true); setError(undefined);
    try { return await action(current.signal); }
    catch (cause) { if (!current.signal.aborted) setError(cause); throw cause; }
    finally { running.current = false; setPending(false); }
  }, []);
  return { pending, error, run, cancel: () => controller.current?.abort() };
}
export function useUpload<T>() {
  const runtime = useMultiEndStack(); const task = useAsyncTask<T>();
  return { ...task, upload: (url: string, file: Blob, options?: UploadOptions) => task.run(signal => runtime.http.upload<T>(url, file, { ...options, signal })) };
}
export function useEventStream(url: string) {
  const runtime = useMultiEndStack(); const [events, setEvents] = useState<string[]>([]); const [error, setError] = useState<unknown>(); const [connected, setConnected] = useState(false);
  const stream = useRef<ReturnType<MultiEndStackRuntime['events']> | undefined>(undefined);
  useEffect(() => () => stream.current?.close(), []);
  const close = () => { stream.current?.close(); setConnected(false); };
  const connect = () => {
    close(); setError(undefined); setConnected(true);
    const current = runtime.events(url, { onEvent(event) { setEvents(previous => [...previous.slice(-19), event.data]); }, onError: setError });
    stream.current = current;
    void current.closed.finally(() => { if (stream.current === current) setConnected(false); }).catch(() => {});
  };
  return { events, error, connected, connect, close };
}
export function useWebSocket(url: string) {
  const runtime = useMultiEndStack(); const [messages, setMessages] = useState<string[]>([]); const [state, setState] = useState('closed'); const [error, setError] = useState<unknown>();
  const connection = useRef<ReturnType<MultiEndStackRuntime['socket']> | undefined>(undefined);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; connection.current?.close(); }, []);
  const connect = () => {
    const active = ++generation.current; connection.current?.close(); setError(undefined);
    const current = runtime.socket(url, { onState(value) { if (generation.current === active) setState(value); }, onMessage(event) { if (generation.current === active) setMessages(previous => [...previous.slice(-19), String(event.data)]); }, onError(cause) { if (generation.current === active) setError(cause); } });
    connection.current = current; setState(current.state); void current.ready.catch(() => {});
  };
  return { state, messages, error, connect, close: () => { generation.current++; connection.current?.close(); setState('closed'); }, send: (message: string) => { if (!connection.current) throw new HttpError('WebSocket is not connected', 0, 'CONFIG'); connection.current.send(message); } };
}
interface BoundaryProps { children: ReactNode; fallback?: ReactNode | ((error: unknown, reset: () => void) => ReactNode); onError?: (error: Error, info: ErrorInfo) => void }
class ErrorBoundary extends Component<BoundaryProps, { error?: Error }> {
  static contextType = RuntimeContext;
  declare context: MultiEndStackRuntime | null;
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { this.context?.reportError(error); this.props.onError?.(error, info); }
  reset = () => this.setState({ error: undefined });
  render() {
    if (!this.state.error) return this.props.children;
    return typeof this.props.fallback === 'function' ? this.props.fallback(this.state.error, this.reset) : this.props.fallback ?? <section role="alert"><p>页面暂时无法显示，请重试。</p><button type="button" onClick={this.reset}>重试</button></section>;
  }
}

/** Keep the public JSX surface compatible with both React 18 and React 19 types. */
export function MultiEndStackErrorBoundary(props: BoundaryProps) { return <ErrorBoundary {...props} />; }
