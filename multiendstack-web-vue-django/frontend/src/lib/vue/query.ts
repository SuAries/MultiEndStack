import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { defineComponent, Fragment, h, inject, readonly, shallowRef, type InjectionKey, type Ref, type Plugin } from 'vue';
import type { SessionStore } from '../runtime/index';
const QueryRevision: InjectionKey<Readonly<Ref<number>>> = Symbol('MultiEndStackQueryRevision');
export function createMultiEndStackQuery(queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } } }), session?: SessionStore): Plugin {
  return { install(app) {
    const revision = shallowRef(0); app.provide(QueryRevision, readonly(revision));
    app.use(VueQueryPlugin, { queryClient });
    const stop = session?.subscribe(() => { void queryClient.cancelQueries().catch(() => {}); queryClient.clear(); revision.value++; });
    app.onUnmount(() => stop?.());
  } };
}
/** Remount user-bound views after a session boundary so observers cannot retain old data. */
export const MultiEndStackQueryBoundary = defineComponent({ name: 'MultiEndStackQueryBoundary', setup(_props, { slots }) {
  const revision = inject(QueryRevision, shallowRef(0));
  return () => h(Fragment, { key: revision.value }, slots.default?.());
} });
export { QueryClient, useQuery, useMutation, useQueryClient } from '@tanstack/vue-query';
