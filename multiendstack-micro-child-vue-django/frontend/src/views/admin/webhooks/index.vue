<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type WebhookView } from '@/api';
import { reportError } from '@/utils/feedback';
import { admin } from '@/store/session';
import { features } from '@/config/features';
import { UiAlert, UiButton, UiTable } from '@/ui';

const items = ref<WebhookView[]>([]);
const error = ref('');
const loading = ref(false);

async function load() {
  if (!features.webhooks) return;
  loading.value = true;
  error.value = '';
  try {
    items.value = (await api.webhooks()).items;
  } catch (cause) {
    error.value = reportError(cause);
    items.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  if (features.webhooks) void load();
});
</script>

<template>
  <section>
    <header class="page-heading">
      <h1>Webhook</h1>
      <p>出站事件钩子目录（演示数据；生产接入需自行鉴权与重试策略）。</p>
    </header>
    <UiAlert v-if="!features.webhooks" type="warning">
      请设置 `VITE_FEATURE_WEBHOOKS=true` 与后端 `MULTIENDSTACK_FEATURE_WEBHOOKS=true`。
    </UiAlert>
    <template v-else>
      <UiAlert v-if="!admin.can('audit:read')" type="warning">缺少 audit:read 权限。</UiAlert>
<div class="toolbar">
        <UiButton :disabled="loading" @click="load">刷新</UiButton>
      </div>
      <UiTable
        :columns="[
          { key: 'id', title: 'ID' },
          { key: 'name', title: '名称' },
          { key: 'version', title: '版本' },
          { key: 'enabled', title: '启用' },
        ]"
        :rows="items.map((row) => ({ ...row, enabled: row.enabled ? '是' : '否' }))"
      />
      <div v-if="!items.length && !loading && !error" class="empty">暂无 Webhook 配置。</div>
    </template>
  </section>
</template>