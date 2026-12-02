import { onMounted, onScopeDispose, ref, shallowRef } from 'vue';
import { admin } from '@/store/session';
import { reportError } from '@/utils/feedback';
export function useAdmin() {
  const state = shallowRef(admin.getSnapshot());
  const unsubscribe = admin.subscribe(() => {
    state.value = admin.getSnapshot();
  });
  onScopeDispose(unsubscribe);
  return state;
}
export function useResource<T>(loader: () => Promise<T>) {
  const data = shallowRef<T | null>(null);
  const loading = ref(true);
  const error = ref('');
  let generation = 0;
  async function reload() {
    const current = ++generation;
    loading.value = true;
    error.value = '';
    try {
      const result = await loader();
      if (current === generation) data.value = result;
    } catch (cause) {
      if (current === generation) error.value = reportError(cause, '加载失败');
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  onMounted(() => {
    void reload();
  });
  onScopeDispose(() => {
    generation++;
  });
  return { data, loading, error, reload };
}
