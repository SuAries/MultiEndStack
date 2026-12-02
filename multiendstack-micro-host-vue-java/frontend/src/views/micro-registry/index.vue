<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { reportError } from '@/utils/feedback';
import { features } from '@/config/features';
import { admin } from '@/store/session';
import { UiAlert, UiButton, UiTable } from '@/ui';

interface MicroAppRecord {
  id: string;
  title: string;
  entry: string;
  routePrefix: string;
  menuPath?: string;
  healthUrl: string;
  grayPercent?: number;
  fallbackUrl?: string;
}

interface MicroAppsFile {
  apps: MicroAppRecord[];
}

type ProbeState = 'idle' | 'loading' | 'ok' | 'fail';

const apps = ref<MicroAppRecord[]>([]);
const error = ref('');
const probes = ref<Record<string, { state: ProbeState; detail: string }>>({});
const activeControllers = new Set<AbortController>();
let unmounted = false;

async function loadRegistry() {
  error.value = '';
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}micro-apps.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`无法读取 micro-apps.json（HTTP ${response.status}）`);
    const payload = (await response.json()) as MicroAppsFile;
    if (!unmounted) apps.value = Array.isArray(payload.apps) ? payload.apps : [];
  } catch (cause) {
    if (!unmounted) {
      error.value = reportError(cause);
      apps.value = [];
    }
  }
}

async function probeHealth(record: MicroAppRecord) {
  probes.value = {
    ...probes.value,
    [record.id]: { state: 'loading', detail: '探针中…' },
  };
  const started = performance.now();
  const controller = new AbortController();
  activeControllers.add(controller);
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(record.healthUrl, { method: 'GET', mode: 'cors', cache: 'no-store', signal: controller.signal });
    if (unmounted) return;
    const latency = Math.round(performance.now() - started);
    if (response.ok) {
      probes.value = { ...probes.value, [record.id]: { state: 'ok', detail: `HTTP ${response.status} · ${latency}ms` } };
    } else {
      probes.value = { ...probes.value, [record.id]: { state: 'fail', detail: `HTTP ${response.status} · ${latency}ms` } };
    }
  } catch (cause) {
    if (unmounted) return;
    const latency = Math.round(performance.now() - started);
    const message = cause instanceof Error ? cause.message : String(cause);
    probes.value = { ...probes.value, [record.id]: { state: 'fail', detail: `${message} · ${latency}ms` } };
  } finally {
    window.clearTimeout(timeout);
    activeControllers.delete(controller);
  }
}

function probeLabel(id: string): string {
  const item = probes.value[id];
  if (!item || item.state === 'idle') return '—';
  if (item.state === 'loading') return '探针中…';
  if (item.state === 'ok') return `正常（${item.detail}）`;
  return `失败（${item.detail}）`;
}

onMounted(() => {
  if (features.microRegistry) void loadRegistry();
});
onBeforeUnmount(() => {
  unmounted = true;
  for (const controller of activeControllers) controller.abort();
  activeControllers.clear();
});
</script>

<template>
  <section class="micro-registry">
    <header class="page-heading">
      <h1>微应用注册表</h1>
      <p>只读查看 Host 静态配置与子应用健康探针（浏览器侧，受 CORS 影响）。</p>
    </header>
    <UiAlert v-if="!features.microRegistry" type="warning">
      特性未启用或当前不是微前端 Host。请设置 `VITE_FEATURE_MICRO_REGISTRY=true`、Host 目标
      `VITE_MULTIENDSTACK_MICRO_ROLE=host`，以及后端 `MULTIENDSTACK_FEATURE_MICRO_REGISTRY=true`。
    </UiAlert>
    <template v-else>
      <UiAlert v-if="!admin.can('menus:read')" type="warning">缺少 menus:read 权限。</UiAlert>
      <div class="toolbar">
        <UiButton @click="loadRegistry">重新加载配置</UiButton>
      </div>
      <div class="panel">
        <UiTable
          :columns="[
            { key: 'id', title: 'ID' },
            { key: 'title', title: '名称' },
            { key: 'entry', title: '入口' },
            { key: 'routePrefix', title: '路由前缀' },
            { key: 'menuPath', title: '菜单绑定' },
            { key: 'healthUrl', title: '健康地址' },
            ...(features.microGray
              ? [
                  { key: 'grayPercent', title: '灰度%' },
                  { key: 'fallbackUrl', title: '降级页' },
                ]
              : []),
          ]"
          :rows="apps.map((row) => ({ ...row, menuPath: row.menuPath ?? '—' }))"
        />
      </div>
      <div v-for="row in apps" :key="row.id" class="probe-card">
        <div class="probe-meta">
          <strong>{{ row.title }}</strong>
          <span class="tag">{{ probeLabel(row.id) }}</span>
        </div>
        <UiButton kind="text" @click="probeHealth(row)">探针</UiButton>
      </div>
      <div v-if="!apps.length && !error" class="empty">配置为空，请编辑 frontend/public/micro-apps.json。</div>
    </template>
  </section>
</template>

<style scoped>
.micro-registry {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.toolbar {
  display: flex;
  gap: 10px;
}
.panel {
  background: #fff;
  border: 1px solid #e5ebf2;
  border-radius: 14px;
  overflow: hidden;
  padding: 4px;
}
.probe-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  background: #fff;
  border: 1px solid #e5ebf2;
  border-radius: 12px;
}
.probe-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.tag {
  font-size: 12px;
  color: #4b6358;
  background: #eef7f2;
  border-radius: 999px;
  padding: 4px 10px;
}
.empty {
  padding: 28px;
  text-align: center;
  color: #66788a;
  background: #f8fafc;
  border: 1px dashed #d5dee8;
  border-radius: 12px;
}
</style>