<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { reportError } from '@/utils/feedback';
import { features } from '@/config/features';
import { loadDesktopDiagnostics, type DesktopDiagnostics } from '@/desktop/diagnostics';
import {
  deleteLocalDraft,
  listLocalDrafts,
  packDesktopLogs,
  saveLocalDraft,
  type LocalDraft,
} from '@/desktop/native';
import { UiAlert, UiButton } from '@/ui';

const diag = ref<DesktopDiagnostics | null>(null);
const error = ref('');
const loading = ref(false);
const nativeMessage = ref('');
const drafts = ref<LocalDraft[]>([]);

async function refresh() {
  loading.value = true;
  error.value = '';
  try {
    diag.value = await loadDesktopDiagnostics();
  } catch (cause) {
    error.value = reportError(cause);
    diag.value = null;
  } finally {
    loading.value = false;
  }
}

async function packLogs() {
  nativeMessage.value = '';
  try {
    const result = await packDesktopLogs();
    nativeMessage.value = `日志已打包：${result.path}（${result.bytes} 字节）`;
  } catch (cause) {
    nativeMessage.value = cause instanceof Error ? cause.message : String(cause);
  }
}

async function refreshDrafts() {
  if (!features.desktopLocalFirst) return;
  try {
    drafts.value = await listLocalDrafts();
  } catch {
    drafts.value = [];
  }
}

async function seedDraft() {
  await saveLocalDraft({ entity: 'desktop-note', payloadJson: JSON.stringify({ sample: true }) });
  await refreshDrafts();
}

async function removeDraft(id: string) {
  await deleteLocalDraft(id);
  await refreshDrafts();
}

onMounted(() => {
  if (features.desktopDiag) void refresh();
  if (features.desktopLocalFirst) void refreshDrafts();
});
</script>

<template>
  <section>
    <header class="page-heading">
      <h1>桌面自检</h1>
      <p>通过原生 IPC 查看应用版本、数据目录与后端代理配置。</p>
    </header>
    <UiAlert v-if="!features.desktopDiag" type="warning">
      特性未启用或当前不是桌面目标。请设置 `VITE_FEATURE_DESKTOP_DIAG=true`、Tauri/Electron 目标，以及后端
      `MULTIENDSTACK_FEATURE_DESKTOP_DIAG=true`。
    </UiAlert>
    <template v-else>
      <div class="toolbar">
        <UiButton :disabled="loading" @click="refresh">刷新</UiButton>
      </div>
<div v-if="loading" class="status-line" role="status">正在读取诊断信息…</div>
      <dl v-else-if="diag" class="settings-panel">
        <div class="settings-row"><dt>应用</dt><dd>{{ diag.appName }} · {{ diag.appVersion }}</dd></div>
        <div class="settings-row"><dt>平台</dt><dd>{{ diag.platform }}</dd></div>
        <div class="settings-row"><dt>桌面目标</dt><dd>{{ diag.desktopTarget }}</dd></div>
        <div class="settings-row"><dt>后端代理</dt><dd>{{ diag.backendUrl }}</dd></div>
        <div class="settings-row"><dt>用户数据目录</dt><dd>{{ diag.userDataDir }}</dd></div>
        <div class="settings-row"><dt>配置目录</dt><dd>{{ diag.configDir }}</dd></div>
      </dl>
      <section v-if="features.desktopNative" class="settings-panel">
        <h2>原生能力</h2>
        <p class="b-muted">托盘 / 全局快捷键由 Electron/Tauri 主进程启用；此处仅触发日志打包 IPC。</p>
        <UiButton @click="packLogs">打包最近日志</UiButton>
        <p v-if="nativeMessage" class="status-line">{{ nativeMessage }}</p>
      </section>
      <section v-if="features.desktopLocalFirst" class="settings-panel">
        <h2>Local-First 草稿</h2>
        <UiButton @click="seedDraft">保存演示草稿</UiButton>
        <UiButton kind="text" @click="refreshDrafts">刷新列表</UiButton>
        <dl>
          <div v-for="item in drafts" :key="item.id" class="settings-row">
            <dt>{{ item.entity }}</dt>
            <dd>{{ item.updatedAt }} · {{ item.syncStatus }} <UiButton kind="text" @click="removeDraft(item.id)">删除</UiButton></dd>
          </div>
        </dl>
      </section>
    </template>
  </section>
</template>