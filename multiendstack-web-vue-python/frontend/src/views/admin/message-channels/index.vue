<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type MessageChannelView } from '@/api';
import { reportError } from '@/utils/feedback';
import { admin } from '@/store/session';
import { features } from '@/config/features';
import { UiAlert, UiButton, UiTable } from '@/ui';

const items = ref<MessageChannelView[]>([]);
const error = ref('');
const loading = ref(false);

async function load() {
  if (!features.messageChannel) return;
  loading.value = true;
  error.value = '';
  try {
    items.value = (await api.messageChannels()).items;
  } catch (cause) {
    error.value = reportError(cause);
    items.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  if (features.messageChannel) void load();
});
</script>

<template>
  <section>
    <header class="page-heading">
      <h1>消息通道</h1>
      <p>契约优先的消息通道注册表（演示数据，仅特性开关开启后可见）。</p>
    </header>
    <UiAlert v-if="!features.messageChannel" type="warning">
      请设置 `VITE_FEATURE_MESSAGE_CHANNEL=true` 与后端 `MULTIENDSTACK_FEATURE_MESSAGE_CHANNEL=true`。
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
          { key: 'provider', title: '提供方' },
          { key: 'enabled', title: '启用' },
        ]"
        :rows="items.map((row) => ({ ...row, enabled: row.enabled ? '是' : '否' }))"
      />
      <div v-if="!items.length && !loading && !error" class="empty">暂无消息通道。</div>
    </template>
  </section>
</template>
