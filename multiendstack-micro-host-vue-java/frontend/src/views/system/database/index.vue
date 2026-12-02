<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { errorMessage } from '@/api';
import {
  activateDatabase,
  databaseDraft,
  databaseEngineName,
  databaseEngines,
  databaseTlsModes,
  getDatabaseSettings,
  hasSavedDatabasePassword,
  isDatabaseEngine,
  isDatabaseTlsMode,
  testDatabase,
  waitForDatabaseSwitch,
  type DatabaseSettingsView,
} from '@/api/database';
import { admin } from '@/store/session';
import { UiButton, UiInput, UiSelect } from '@/ui';

const controller = new AbortController();
const settings = ref<DatabaseSettingsView>();
const form = ref(databaseDraft('postgresql'));
const busy = ref<'load' | 'test' | 'activate'>();
const error = ref('');
const notice = ref('');
const savedPassword = computed(() => hasSavedDatabasePassword(form.value, settings.value));

watch(form, () => {
  if (!busy.value) {
    error.value = '';
    notice.value = '';
  }
}, { deep: true });

async function load() {
  busy.value = 'load';
  error.value = '';
  try {
    const view = await getDatabaseSettings(controller.signal);
    settings.value = view;
    form.value = databaseDraft(isDatabaseEngine(view.activeEngine) ? view.activeEngine : 'postgresql', view);
  } catch (cause) {
    if (!controller.signal.aborted) error.value = errorMessage(cause);
  } finally {
    busy.value = undefined;
  }
}

function selectEngine(engine: unknown) {
  if (isDatabaseEngine(engine)) form.value = databaseDraft(engine, settings.value);
}

async function submit(action: 'test' | 'activate') {
  if (busy.value || !settings.value) return;
  if (!form.value.host.trim() || !form.value.database.trim() || !form.value.username.trim() ||
    !Number.isInteger(form.value.port) || form.value.port < 1 || form.value.port > 65535) {
    error.value = '请填写主机、数据库和用户名，端口须在 1 至 65535 之间';
    notice.value = '';
    return;
  }
  busy.value = action;
  error.value = '';
  notice.value = '';
  try {
    const input = { ...form.value, database: form.value.database.trim() };
    if (action === 'test') {
      const { latencyMs } = await testDatabase(input, controller.signal);
      notice.value = '连接成功（' + latencyMs + ' ms）';
      return;
    }
    const { id } = await activateDatabase(input, controller.signal);
    form.value.password = '';
    notice.value = '正在检查迁移并切换数据库，请稍候…';
    const result = await waitForDatabaseSwitch(id, controller.signal);
    if (result.status === 'failed') throw new Error(result.message);
    notice.value = result.message;
    admin.clear();
  } catch (cause) {
    if (!controller.signal.aborted) {
      error.value = errorMessage(cause);
      notice.value = '';
    }
  } finally {
    busy.value = undefined;
  }
}

onMounted(load);
onBeforeUnmount(() => controller.abort());
</script>

<template>
  <section class="database-settings">
    <header class="page-heading">
      <h1>数据库配置</h1>
      <p>配置后端使用的 PostgreSQL 或 MySQL 连接。</p>
    </header>

    <p v-if="busy === 'load'" class="status-line" role="status">正在加载数据库配置…</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <UiButton v-if="!settings && busy !== 'load'" @click="load">重新加载</UiButton>

    <template v-if="settings">
      <section class="panel database-settings-panel">
        <h2>当前连接</h2>
        <p><strong>{{ databaseEngineName(settings.activeEngine) }}</strong></p>
        <p v-if="settings.activeConnection" class="field-hint database-settings-address">
          {{ settings.activeConnection.host }}:{{ settings.activeConnection.port }} / {{ settings.activeConnection.database }}
        </p>
      </section>

      <form class="panel database-settings-panel" @submit.prevent="submit('activate')">
        <h2>连接配置</h2>
        <div class="form-grid">
          <label class="field">
            <span>数据库类型</span>
            <UiSelect :model-value="form.engine" :options="databaseEngines" :disabled="!!busy"
              aria-label="数据库类型" @update:model-value="selectEngine" />
          </label>
          <label class="field">
            <span>TLS</span>
            <UiSelect :model-value="form.tlsMode" :options="databaseTlsModes" :disabled="!!busy"
              aria-label="TLS" @update:model-value="value => { if (isDatabaseTlsMode(value)) form.tlsMode = value; }" />
          </label>
          <label class="field">
            <span>主机</span>
            <UiInput v-model="form.host" required :disabled="!!busy" aria-label="主机" />
          </label>
          <label class="field">
            <span>端口</span>
            <UiInput :model-value="String(form.port || '')" type="number" :min="1" :max="65535" :step="1" required :disabled="!!busy"
              aria-label="端口" @update:model-value="value => form.port = Number(value)" />
          </label>
          <label class="field">
            <span>数据库名</span>
            <UiInput v-model="form.database" required :disabled="!!busy" aria-label="数据库名" />
          </label>
          <label class="field">
            <span>用户名</span>
            <UiInput v-model="form.username" required :disabled="!!busy" aria-label="用户名" />
          </label>
          <label class="field wide">
            <span>密码</span>
            <UiInput v-model="form.password" type="password" autocomplete="new-password" :disabled="!!busy"
              :placeholder="savedPassword ? '已保存密码，留空沿用' : '请输入数据库密码'" aria-label="密码" />
          </label>
        </div>
        <p class="field-hint">切换会初始化目标库的 MultiEndStack 表并重启后端，完成后需要重新登录。两边的数据分别保存在各自的库里。</p>
        <div class="database-settings-actions">
          <UiButton :disabled="!!busy" :loading="busy === 'test'" @click="submit('test')">测试连接</UiButton>
          <UiButton kind="primary" html-type="submit" :disabled="!!busy" :loading="busy === 'activate'">保存并切换</UiButton>
        </div>
      </form>
    </template>
  </section>
</template>
