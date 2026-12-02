<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import {
  api,
  type Audit,
  type ObservabilityHealth,
  type SessionRow,
} from '@/api';
import { reportError } from '@/utils/feedback';
import { admin } from '@/store/session';
import { features } from '@/config/features';
import { UiAlert, UiButton, UiInput, UiTable } from '@/ui';

const tab = ref<'audit' | 'sessions' | 'health'>('audit');
const error = ref('');
const loading = ref(false);
const audits = ref<Audit[]>([]);
const total = ref(0);
const page = ref(1);
const size = 20;
const filters = reactive({ actor: '', action: '', from: '', to: '' });
const sessions = ref<SessionRow[]>([]);
const health = ref<ObservabilityHealth | null>(null);

async function loadAudit() {
  if (!admin.can('audit:read')) return;
  loading.value = true;
  error.value = '';
  try {
    const result = await api.auditSearch({
      actor: filters.actor.trim() || undefined,
      action: filters.action.trim() || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      page: page.value,
      size,
    });
    audits.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    loading.value = false;
  }
}

async function loadSessions() {
  if (!admin.can('sessions:read')) return;
  loading.value = true;
  error.value = '';
  try {
    sessions.value = (await api.sessions()).items;
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    loading.value = false;
  }
}

async function loadHealth() {
  if (!admin.can('audit:read')) return;
  loading.value = true;
  error.value = '';
  try {
    health.value = await api.observabilityHealth();
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    loading.value = false;
  }
}

async function switchTab(next: typeof tab.value) {
  tab.value = next;
  if (next === 'audit') await loadAudit();
  if (next === 'sessions') await loadSessions();
  if (next === 'health') await loadHealth();
}

async function revoke(id: string) {
  if (!admin.can('sessions:write')) return;
  error.value = '';
  try {
    await api.revokeSession(id);
    await loadSessions();
  } catch (cause) {
    error.value = reportError(cause);
  }
}

onMounted(() => {
  if (features.observability) void loadAudit();
});
</script>

<template>
  <section>
    <header class="page-heading">
      <h1>可观测中心</h1>
      <p>审计检索、在线会话与后端健康探针。</p>
    </header>
    <UiAlert v-if="!features.observability" type="warning">
      特性开关未开启。请设置 `VITE_FEATURE_OBSERVABILITY=true` 与后端
      `MULTIENDSTACK_FEATURE_OBSERVABILITY=true` 后重新生成或重启。
    </UiAlert>
    <template v-else>
      <div class="toolbar" role="tablist">
        <UiButton :kind="tab === 'audit' ? 'primary' : 'text'" @click="switchTab('audit')">审计</UiButton>
        <UiButton :kind="tab === 'sessions' ? 'primary' : 'text'" @click="switchTab('sessions')">会话</UiButton>
        <UiButton :kind="tab === 'health' ? 'primary' : 'text'" @click="switchTab('health')">健康</UiButton>
      </div>
<div v-if="loading" class="status-line" role="status">正在加载…</div>

      <section v-if="tab === 'audit'" class="panel">
        <form class="toolbar" @submit.prevent="page = 1; loadAudit()">
          <UiInput v-model="filters.actor" placeholder="操作人" aria-label="操作人" />
          <UiInput v-model="filters.action" placeholder="动作" aria-label="动作" />
          <UiInput v-model="filters.from" placeholder="开始时间 ISO" aria-label="开始时间" />
          <UiInput v-model="filters.to" placeholder="结束时间 ISO" aria-label="结束时间" />
          <UiButton type="submit">查询</UiButton>
        </form>
        <UiTable
          :columns="[
            { key: 'actor', title: '操作人' },
            { key: 'action', title: '动作' },
            { key: 'target', title: '对象' },
            { key: 'createdAt', title: '时间' },
          ]"
          :rows="audits"
        />
        <div class="toolbar">
          <span>共 {{ total }} 条</span>
          <UiButton :disabled="page <= 1" @click="page -= 1; loadAudit()">上一页</UiButton>
          <UiButton :disabled="page * size >= total" @click="page += 1; loadAudit()">下一页</UiButton>
        </div>
      </section>

      <section v-else-if="tab === 'sessions'" class="panel">
        <UiAlert v-if="!admin.can('sessions:read')" type="warning">缺少 sessions:read 权限</UiAlert>
        <div v-for="item in sessions" :key="item.id" class="audit-row">
          <strong>{{ item.displayName || item.username }}</strong>
          <span>{{ item.username }}</span>
          <span class="tag">{{ item.id.slice(0, 8) }}…</span>
          <time>{{ item.expiresAt }}</time>
          <span v-if="item.current" class="tag">当前</span>
          <UiButton
            v-if="admin.can('sessions:write') && !item.current"
            kind="text"
            @click="revoke(item.id)"
          >强制下线</UiButton>
        </div>
        <div v-if="!sessions.length" class="empty">暂无在线会话</div>
      </section>

      <section v-else class="panel">
        <dl v-if="health" class="settings-panel">
          <div class="settings-row"><dt>状态</dt><dd>{{ health.status }}</dd></div>
          <div class="settings-row"><dt>数据库</dt><dd>{{ health.database.ok ? '正常' : '异常' }}（{{ health.database.mode }}）</dd></div>
          <div class="settings-row"><dt>会话存储</dt><dd>{{ health.sessionStore.mode }} / listable={{ health.sessionStore.listable }}</dd></div>
          <div class="settings-row"><dt>限流键</dt><dd>{{ health.rateLimit.activeKeys }} / {{ health.rateLimit.maxKeys }}</dd></div>
        </dl>
      </section>
    </template>
  </section>
</template>
