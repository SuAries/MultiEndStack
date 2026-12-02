import { defineComponent, h, inject, onErrorCaptured, onScopeDispose, readonly, ref, shallowRef, type InjectionKey, type Plugin } from 'vue';
import { createRuntime, type MultiEndStackRuntime, type SessionSnapshot, type UploadOptions } from '../runtime/index';
export { createRuntime, getErrorMessage } from '../runtime/index';
export type { MultiEndStackRuntime } from '../runtime/index';

export const MultiEndStackKey: InjectionKey<MultiEndStackRuntime> = Symbol('MultiEndStack');
export function createMultiEndStackVue(options: { runtime?: MultiEndStackRuntime; integrations?: readonly Plugin[]; onError?: (error: unknown) => void } = {}): Plugin & { runtime: MultiEndStackRuntime } {
  const runtime = options.runtime ?? createRuntime();
  const owned = !options.runtime; let mounts = 0;
  return { runtime, install(app) {
    mounts++; app.provide(MultiEndStackKey, runtime);
    for (const integration of options.integrations ?? []) app.use(integration);
    const previous = app.config.errorHandler;
    app.config.errorHandler = (error, instance, info) => { runtime.reportError(error); options.onError?.(error); previous?.(error, instance, info); };
    app.onUnmount(() => { mounts--; if (owned && mounts === 0) runtime.destroy(); });
  } };
}
export function useMultiEndStack(): MultiEndStackRuntime {
  const runtime = inject(MultiEndStackKey);
  if (!runtime) throw new Error('Install createMultiEndStackVue before using MultiEndStack composables');
  return runtime;
}
export function useSession() {
  const runtime = useMultiEndStack();
  const session = shallowRef<SessionSnapshot>(runtime.session.getSnapshot());
  const unsubscribe = runtime.session.subscribe(() => { session.value = runtime.session.getSnapshot(); });
  onScopeDispose(unsubscribe);
  return { session: readonly(session), set: runtime.session.set, clear: runtime.session.clear, can: (permission: string | readonly string[], mode?: 'all' | 'any') => { void session.value; return runtime.session.can(permission, mode); } };
}
export function useAsyncTask<T>() {
  const pending = ref(false);
  const error = shallowRef<unknown>();
  let controller: AbortController | undefined;
  const cancel = () => controller?.abort();
  onScopeDispose(cancel);
  const run = async (action: (signal: AbortSignal) => Promise<T>) => {
    if (pending.value) return undefined;
    controller = new AbortController(); pending.value = true; error.value = undefined;
    try { return await action(controller.signal); }
    catch (cause) { if (!controller.signal.aborted) error.value = cause; throw cause; }
    finally { pending.value = false; }
  };
  return { pending: readonly(pending), error: readonly(error), run, cancel };
}
export function useUpload<T>() {
  const runtime = useMultiEndStack(); const task = useAsyncTask<T>();
  return { ...task, upload: (url: string, file: Blob, options?: UploadOptions) => task.run(signal => runtime.http.upload<T>(url, file, { ...options, signal })) };
}
export function useEventStream(url: string) {
  const runtime = useMultiEndStack();
  const events = shallowRef<string[]>([]); const error = shallowRef<unknown>(); const connected = ref(false);
  let stream: ReturnType<MultiEndStackRuntime['events']> | undefined;
  const close = () => { stream?.close(); connected.value = false; };
  const connect = () => {
    close(); error.value = undefined; connected.value = true;
    const current = runtime.events(url, { onEvent(event) { if (stream === current) events.value = [...events.value.slice(-19), event.data]; }, onError(cause) { if (stream === current) error.value = cause; } });
    stream = current; void current.closed.finally(() => { if (stream === current) connected.value = false; }).catch(() => {});
  };
  onScopeDispose(close);
  return { events: readonly(events), error: readonly(error), connected: readonly(connected), connect, close };
}
export function useWebSocket(url: string) {
  const runtime = useMultiEndStack(); const messages = shallowRef<string[]>([]); const state = ref('closed'); const error = shallowRef<unknown>();
  let connection: ReturnType<MultiEndStackRuntime['socket']> | undefined; let generation = 0;
  const close = () => { generation++; connection?.close(); state.value = 'closed'; };
  const connect = () => {
    close(); const active = generation; error.value = undefined;
    connection = runtime.socket(url, { onState(value) { if (generation === active) state.value = value; }, onMessage(event) { if (generation === active) messages.value = [...messages.value.slice(-19), String(event.data)]; }, onError(cause) { if (generation === active) error.value = cause; } });
    state.value = connection.state; void connection.ready.catch(() => {});
  };
  onScopeDispose(close);
  return { state: readonly(state), messages: readonly(messages), error: readonly(error), connect, close, send: (message: string) => connection?.send(message) };
}
export const MultiEndStackErrorBoundary = defineComponent({
  name: 'MultiEndStackErrorBoundary',
  setup(_props, { slots }) {
    const runtime = useMultiEndStack(); const error = shallowRef<unknown>();
    onErrorCaptured(cause => { error.value = cause; runtime.reportError(cause); return false; });
    const reset = () => { error.value = undefined; };
    return () => error.value ? slots.fallback?.({ error: error.value, reset }) ?? h('section', { role: 'alert' }, [h('p', '页面暂时无法显示，请重试。'), h('button', { type: 'button', onClick: reset }, '重试')]) : slots.default?.();
  },
});
