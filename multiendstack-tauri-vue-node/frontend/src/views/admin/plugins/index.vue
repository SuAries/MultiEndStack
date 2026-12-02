<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type PluginView } from '@/api';
import { reportError } from '@/utils/feedback';
import { admin } from '@/store/session';
import { features } from '@/config/features';
import { UiAlert, UiButton, UiTable } from '@/ui';

const items = ref<PluginView[]>([]);
const error = ref('');
const loading = ref(false);

async function load() {
  if (!features.plugins) return;
  loading.value = true;
  error.value = '';
  try {
    items.value = (await api.plugins()).items;
  } catch (cause) {
    error.value = reportError(cause);
    items.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  if (features.plugins) void load();
});
</script>

<template>
  <section>
    <header class="page-heading">
      <h1>插件管理</h1>
      <p>契约优先的插件注册表（演示数据，仅特性开关开启后可见）。</p>
    </header>
    <UiAlert v-if="!features.plugins" type="warning">
      请设置 `VITE_FEATURE_PLUGINS=true` 与后端 `MULTIENDSTACK_FEATURE_PLUGINS=true`。
    </UiAlert>
    <template v-else>
      <UiAlert v-if="!admin.can('menus:read')" type="warning">缺少 menus:read 权限。</UiAlert>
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
      <div v-if="!items.length && !loading && !error" class="empty">暂无已注册插件。</div>
    </template>
  </section>
</template>