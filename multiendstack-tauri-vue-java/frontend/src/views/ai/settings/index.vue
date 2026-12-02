<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  api,
  type AiProfile,
  type AiProfileInput,
} from '@/api';
import { reportError, reportSuccess } from '@/utils/feedback';
import {
  emptyAiProfileInput,
  normalizeBaseUrl,
} from '@/api/ai-config';
import {
  AI_ENVIRONMENT_TAGS,
  AI_PROVIDER_PRESETS,
  environmentLabel,
  findAiProvider,
  suggestedModelsFor,
  type AiEnvironmentTag,
} from '@/api/ai-providers';
import { admin } from '@/store/session';
import {
  UiButton,
  UiEmpty,
  UiInput,
  UiSegmented,
  UiSelect,
  UiSpin,
  UiSwitch,
  UiTag,
  UiTextarea,
} from '@/ui';
import AppDialog from '@/components/AppDialog.vue';

type TabKey = 'config' | 'providers';

const tab = ref<TabKey>('config');
const profiles = ref<AiProfile[]>([]);
const activeProfileId = ref<number | null>(null);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const search = ref('');
const environmentFilter = ref<AiEnvironmentTag | ''>('');
const testingIds = ref<Set<number>>(new Set());
const testMessages = ref<Record<number, string>>({});
const editorOpen = ref(false);
const editingId = ref<number | null>(null);
const deleting = ref<AiProfile | null>(null);
const form = ref<AiProfileInput>(emptyAiProfileInput());
const modelSuggestions = ref<string[]>([]);
const probing = ref(false);
const probeMessage = ref('');
const dialogTesting = ref(false);
const dialogTestMessage = ref('');
const canWrite = computed(() => admin.can('ai:write'));
const canTestFromEditor = computed(() => {
  if (!canWrite.value || dialogTesting.value || busy.value) return false;
  if (form.value.clearApiKey) return !!form.value.apiKey?.trim();
  if (form.value.apiKey?.trim()) return !!normalizeBaseUrl(form.value.baseUrl);
  if (editingId.value != null) {
    return !!profiles.value.find((item) => item.id === editingId.value)?.hasApiKey;
  }
  return false;
});
const modelOptions = computed(() =>
  modelSuggestions.value.map((item) => ({ label: item, value: item })),
);

const activeProfile = computed(
  () => profiles.value.find((item) => item.id === activeProfileId.value) ?? null,
);
const enabledCount = computed(() => profiles.value.filter((item) => item.enabled).length);
const filteredProfiles = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  return profiles.value.filter((item) => {
    if (environmentFilter.value && item.environmentTag !== environmentFilter.value) return false;
    if (!keyword) return true;
    const provider = findAiProvider(item.providerId).name.toLowerCase();
    return (
      item.name.toLowerCase().includes(keyword) ||
      provider.includes(keyword) ||
      item.model.toLowerCase().includes(keyword) ||
      item.baseUrl.toLowerCase().includes(keyword)
    );
  });
});
const providerOptions = AI_PROVIDER_PRESETS.map((item) => ({
  label: item.name,
  value: item.providerId,
}));
const environmentOptions = AI_ENVIRONMENT_TAGS.map((item) => ({
  label: item.label,
  value: item.value,
}));

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const data = await api.aiProfiles();
    profiles.value = data.profiles;
    activeProfileId.value = data.activeProfileId;
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    loading.value = false;
  }
}

function seedModelSuggestions(providerId: string, currentModel?: string) {
  const items = suggestedModelsFor(providerId);
  if (currentModel?.trim() && !items.includes(currentModel.trim())) {
    items.unshift(currentModel.trim());
  }
  modelSuggestions.value = items;
  probeMessage.value = items.length
    ? '可先从下拉选择常用模型，填写 API Key 后可拉取远端完整列表'
    : '填写 API Key 后可拉取远端模型列表';
}

function openCreate(providerId?: string) {
  if (!canWrite.value) return;
  editingId.value = null;
  dialogTestMessage.value = '';
  const preset = findAiProvider(providerId ?? 'openai');
  form.value = {
    ...emptyAiProfileInput(preset.providerId),
    name: preset.name,
    baseUrl: preset.baseUrl,
    model: preset.model,
  };
  seedModelSuggestions(preset.providerId, preset.model);
  editorOpen.value = true;
  tab.value = 'config';
}

function openEdit(profile: AiProfile) {
  if (!canWrite.value) return;
  editingId.value = profile.id;
  dialogTestMessage.value = '';
  form.value = {
    name: profile.name,
    providerId: profile.providerId,
    baseUrl: profile.baseUrl,
    apiKey: '',
    model: profile.model,
    systemPrompt: profile.systemPrompt,
    environmentTag: profile.environmentTag,
    enabled: profile.enabled,
    isDefault: profile.isDefault,
    note: profile.note,
    clearApiKey: false,
  };
  seedModelSuggestions(profile.providerId, profile.model);
  editorOpen.value = true;
}

async function testFromEditor() {
  if (!canTestFromEditor.value) return;
  dialogTesting.value = true;
  dialogTestMessage.value = '';
  try {
    const result = await api.testAiConnection({
      baseUrl: normalizeBaseUrl(form.value.baseUrl),
      apiKey: form.value.apiKey?.trim() || undefined,
      profileId: form.value.clearApiKey ? null : editingId.value,
    });
    dialogTestMessage.value = result.ok
      ? `${result.message}（${result.latencyMs} ms）`
      : result.message;
    if (result.ok) reportSuccess(dialogTestMessage.value);
  } catch (cause) {
    dialogTestMessage.value = reportError(cause);
  } finally {
    dialogTesting.value = false;
  }
}

watch(
  () => form.value.providerId,
  (providerId, previous) => {
    if (!editorOpen.value || providerId === previous) return;
    const preset = findAiProvider(providerId);
    const previousPreset = previous ? findAiProvider(previous) : null;
    if (!form.value.baseUrl.trim() || form.value.baseUrl === previousPreset?.baseUrl) {
      form.value.baseUrl = preset.baseUrl;
    }
    if (!form.value.model.trim() || form.value.model === previousPreset?.model) {
      form.value.model = preset.model;
    }
    if (!form.value.name.trim() || form.value.name === previousPreset?.name) {
      form.value.name = preset.name;
    }
    seedModelSuggestions(providerId, form.value.model);
  },
);

async function fetchModels() {
  if (!canWrite.value) return;
  probing.value = true;
  probeMessage.value = '';
  error.value = '';
  try {
    const result = await api.probeAiModels({
      baseUrl: normalizeBaseUrl(form.value.baseUrl),
      apiKey: form.value.apiKey?.trim() || undefined,
      profileId: editingId.value,
    });
    // After probe, only keep remote models — do not merge local preset defaults.
    const items = [...result.items];
    modelSuggestions.value = items;
    probeMessage.value = result.message || (items.length ? `已拉取 ${items.length} 个模型` : '未返回可用模型');
    if (items.length) {
      const current = form.value.model.trim();
      if (!current || !items.includes(current)) {
        form.value.model = items[0];
      }
    }
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    probing.value = false;
  }
}

async function saveProfile() {
  if (!canWrite.value) return;
  busy.value = true;
  error.value = '';
  try {
    const payload: AiProfileInput = {
      name: form.value.name.trim(),
      providerId: form.value.providerId,
      baseUrl: normalizeBaseUrl(form.value.baseUrl),
      model: form.value.model.trim(),
      systemPrompt: form.value.systemPrompt,
      environmentTag: form.value.environmentTag,
      enabled: form.value.enabled,
      isDefault: form.value.isDefault,
      note: form.value.note.trim(),
      clearApiKey: form.value.clearApiKey,
    };
    if (form.value.apiKey?.trim()) payload.apiKey = form.value.apiKey.trim();
    if (editingId.value == null) await api.createAiProfile(payload);
    else await api.saveAiProfile(editingId.value, payload);
    editorOpen.value = false;
    reportSuccess('配置已保存');
    await load();
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    busy.value = false;
  }
}

async function activate(profile: AiProfile) {
  if (!canWrite.value || !profile.enabled) return;
  busy.value = true;
  error.value = '';
  try {
    const data = await api.setActiveAiProfile({ activeProfileId: profile.id });
    profiles.value = data.profiles;
    activeProfileId.value = data.activeProfileId;
    reportSuccess(`已激活「${profile.name}」`);
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    busy.value = false;
  }
}

async function testConnection(profile: AiProfile) {
  if (!canWrite.value) return;
  const next = new Set(testingIds.value);
  next.add(profile.id);
  testingIds.value = next;
  testMessages.value = { ...testMessages.value, [profile.id]: '' };
  try {
    const result = await api.testAiProfile(profile.id);
    testMessages.value = {
      ...testMessages.value,
      [profile.id]: result.ok
        ? `${result.message}（${result.latencyMs} ms）`
        : result.message,
    };
  } catch (cause) {
    testMessages.value = { ...testMessages.value, [profile.id]: reportError(cause) };
  } finally {
    const done = new Set(testingIds.value);
    done.delete(profile.id);
    testingIds.value = done;
  }
}

async function confirmDelete() {
  if (!deleting.value || !canWrite.value) return;
  busy.value = true;
  error.value = '';
  try {
    await api.deleteAiProfile(deleting.value.id);
    reportSuccess(`已删除「${deleting.value.name}」`);
    deleting.value = null;
    await load();
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <section class="ai-settings">
    <header class="page-heading">
      <h1>AI 接口设置</h1>
      <p>参考多配置模型：服务商目录、连接配置与活动配置分离；密钥只保存在服务端，不会回传明文。</p>
    </header>

    <div class="ai-tabs" role="tablist" aria-label="AI 服务分区">
      <button
        type="button"
        role="tab"
        class="ai-tab"
        :aria-selected="tab === 'config'"
        :class="{ active: tab === 'config' }"
        @click="tab = 'config'"
      >
        配置与偏好
      </button>
      <button
        type="button"
        role="tab"
        class="ai-tab"
        :aria-selected="tab === 'providers'"
        :class="{ active: tab === 'providers' }"
        @click="tab = 'providers'"
      >
        服务商
      </button>
    </div>
<UiSpin :spinning="loading">
      <div v-if="tab === 'config'" class="ai-layout">
        <section class="ai-main panel">
          <div class="ai-section-head">
            <div>
              <h2>服务配置</h2>
              <p>{{ profiles.length }} 个配置 · {{ enabledCount }} 个已启用</p>
            </div>
            <UiButton
              v-if="canWrite"
              kind="primary"
              :disabled="busy"
              @click="openCreate()"
            >
              新建配置
            </UiButton>
          </div>

          <div class="ai-active" :class="{ empty: !activeProfile }">
            <div class="ai-active-label">当前激活</div>
            <template v-if="activeProfile">
              <strong>{{ activeProfile.name }}</strong>
              <p>
                {{ findAiProvider(activeProfile.providerId).name }} ·
                {{ activeProfile.model }} ·
                {{ environmentLabel(activeProfile.environmentTag) }}
              </p>
              <div class="ai-active-actions">
                <UiButton kind="text" :disabled="busy" @click="openEdit(activeProfile)">
                  编辑此配置
                </UiButton>
                <UiButton
                  kind="text"
                  :loading="testingIds.has(activeProfile.id)"
                  :disabled="busy"
                  @click="testConnection(activeProfile)"
                >
                  测试连接
                </UiButton>
              </div>
              <p v-if="testMessages[activeProfile.id]" class="field-hint">
                {{ testMessages[activeProfile.id] }}
              </p>
            </template>
            <p v-else class="field-hint">尚未选择配置，请先添加并启用。</p>
          </div>

          <div class="ai-toolbar">
            <UiInput
              v-model="search"
              placeholder="搜索名称、服务商或模型"
              aria-label="搜索配置"
            />
            <UiSegmented
              :model-value="environmentFilter || 'all'"
              aria-label="环境筛选"
              :options="[
                { label: '全部环境', value: 'all' },
                ...environmentOptions,
              ]"
              @update:model-value="
                (value) => (environmentFilter = value === 'all' ? '' : (value as AiEnvironmentTag))
              "
            />
          </div>

          <div v-if="!profiles.length" class="ai-empty">
            <UiEmpty description="还没有配置。添加 AI 服务后，可保存模型与连接信息。" />
            <UiButton v-if="canWrite" kind="primary" @click="openCreate()">新建配置</UiButton>
          </div>
          <div v-else-if="!filteredProfiles.length" class="ai-empty">
            <UiEmpty description="没有匹配的配置，调整关键词或环境后再试。" />
            <UiButton
              kind="text"
              @click="
                search = '';
                environmentFilter = '';
              "
            >
              清除筛选
            </UiButton>
          </div>
          <div v-else class="ai-profile-grid">
            <article
              v-for="profile in filteredProfiles"
              :key="profile.id"
              class="ai-profile-card"
              :class="{ active: profile.id === activeProfileId }"
            >
              <div class="ai-profile-top">
                <div>
                  <h3>{{ profile.name }}</h3>
                  <p>{{ findAiProvider(profile.providerId).name }}</p>
                </div>
                <div class="ai-profile-tags">
                  <UiTag v-if="profile.id === activeProfileId">活动</UiTag>
                  <UiTag v-if="profile.isDefault">默认</UiTag>
                  <UiTag>{{ environmentLabel(profile.environmentTag) }}</UiTag>
                </div>
              </div>
              <dl class="ai-profile-meta">
                <div>
                  <dt>模型</dt>
                  <dd>{{ profile.model }}</dd>
                </div>
                <div>
                  <dt>Base URL</dt>
                  <dd>{{ profile.baseUrl }}</dd>
                </div>
                <div>
                  <dt>密钥</dt>
                  <dd>{{ profile.hasApiKey ? '已保存' : '未配置' }}</dd>
                </div>
              </dl>
              <p v-if="profile.note" class="field-hint">{{ profile.note }}</p>
              <p v-if="testMessages[profile.id]" class="field-hint">{{ testMessages[profile.id] }}</p>
              <div class="ai-profile-actions">
                <UiButton
                  v-if="canWrite && profile.enabled && profile.id !== activeProfileId"
                  kind="primary"
                  :disabled="busy"
                  @click="activate(profile)"
                >
                  设为活动
                </UiButton>
                <UiButton
                  v-if="canWrite"
                  kind="text"
                  :loading="testingIds.has(profile.id)"
                  :disabled="busy"
                  @click="testConnection(profile)"
                >
                  测试
                </UiButton>
                <UiButton
                  v-if="canWrite"
                  kind="text"
                  :disabled="busy"
                  @click="openEdit(profile)"
                >
                  编辑
                </UiButton>
                <UiButton
                  v-if="canWrite"
                  kind="danger"
                  :disabled="busy"
                  @click="deleting = profile"
                >
                  删除
                </UiButton>
              </div>
            </article>
          </div>
        </section>

        <aside class="ai-side panel">
          <h2>使用偏好</h2>
          <p class="field-hint">文字任务默认使用当前活动配置；在此查看生效信息与安全说明。</p>
          <div class="ai-pref-block">
            <strong>活动配置</strong>
            <p v-if="activeProfile">
              {{ activeProfile.name }} · {{ activeProfile.model }}
            </p>
            <p v-else class="field-hint">未指定</p>
            <UiButton
              v-if="activeProfile && canWrite"
              kind="text"
              @click="openEdit(activeProfile)"
            >
              编辑此配置
            </UiButton>
          </div>
          <div class="ai-pref-block">
            <strong>数据与密钥</strong>
            <p class="field-hint">
              API Key 仅保存在服务端数据库，列表接口只返回是否已配置；编辑时留空表示保留原密钥。
            </p>
          </div>
        </aside>
      </div>

      <section v-else class="panel ai-providers">
        <div class="ai-section-head">
          <div>
            <h2>AI 服务商</h2>
            <p>管理服务商目录与连接支持；具体模型密钥仍保存在对应配置中。</p>
          </div>
        </div>
        <div class="ai-provider-grid">
          <article
            v-for="provider in AI_PROVIDER_PRESETS"
            :key="provider.providerId"
            class="ai-provider-card"
          >
            <h3>{{ provider.name }}</h3>
            <p>{{ provider.description }}</p>
            <dl class="ai-profile-meta">
              <div>
                <dt>默认 Base URL</dt>
                <dd>{{ provider.baseUrl }}</dd>
              </div>
              <div>
                <dt>默认模型</dt>
                <dd>{{ provider.model || '自定义' }}</dd>
              </div>
            </dl>
            <UiButton
              v-if="canWrite"
              kind="primary"
              :disabled="busy"
              @click="openCreate(provider.providerId)"
            >
              使用此服务商
            </UiButton>
          </article>
        </div>
        <p class="field-hint ai-lock-note">API Key 保存在服务端，不会写入浏览器本地存储。</p>
      </section>
    </UiSpin>

    <AppDialog
      v-if="editorOpen"
      :title="editingId == null ? '新建 AI 配置' : '编辑 AI 配置'"
      width="720px"
      :busy="busy"
      @close="editorOpen = false"
    >
      <form class="modal-body ai-editor" @submit.prevent="saveProfile">
        <label class="field">
          <span>名称</span>
          <UiInput v-model="form.name" required aria-label="配置名称" />
        </label>
        <label class="field">
          <span>服务商</span>
          <UiSelect
            v-model="form.providerId"
            :options="providerOptions"
            aria-label="服务商"
          />
        </label>
        <label class="field">
          <span>Base URL</span>
          <UiInput v-model="form.baseUrl" required aria-label="Base URL" />
        </label>
        <label class="field">
          <span>API Key</span>
          <UiInput
            v-model="form.apiKey"
            type="password"
            :placeholder="
              editingId != null
                ? profiles.find((item) => item.id === editingId)?.hasApiKey
                  ? '已保存，留空表示不修改'
                  : '输入 API Key'
                : '输入 API Key'
            "
            aria-label="API Key"
            autocomplete="new-password"
          />
        </label>
        <label v-if="editingId != null" class="settings-row">
          <span>清除已保存密钥</span>
          <UiSwitch v-model="form.clearApiKey" aria-label="清除已保存密钥" />
        </label>
        <div class="field">
          <span>默认模型</span>
          <div class="ai-model-row">
            <UiSelect
              v-if="modelOptions.length"
              :model-value="form.model"
              aria-label="默认模型"
              :options="modelOptions"
              @update:model-value="form.model = String($event ?? '')"
            />
            <UiInput
              v-else
              v-model="form.model"
              required
              aria-label="默认模型"
              placeholder="例如 gpt-4o-mini，或先拉取模型"
            />
            <UiButton
              kind="default"
              :loading="probing"
              :disabled="busy || probing"
              @click="fetchModels"
            >
              拉取模型
            </UiButton>
          </div>
          <p v-if="probeMessage" class="field-hint">{{ probeMessage }}</p>
        </div>
        <label class="field">
          <span>系统提示词</span>
          <UiTextarea v-model="form.systemPrompt" :rows="4" aria-label="系统提示词" />
        </label>
        <label class="field">
          <span>环境</span>
          <UiSegmented
            v-model="form.environmentTag"
            :options="environmentOptions"
            aria-label="环境"
          />
        </label>
        <label class="field">
          <span>备注</span>
          <UiInput v-model="form.note" aria-label="备注" />
        </label>
        <div class="settings-row">
          <span>启用此配置</span>
          <UiSwitch v-model="form.enabled" aria-label="启用此配置" />
        </div>
        <div class="settings-row">
          <span>设为默认配置</span>
          <UiSwitch v-model="form.isDefault" aria-label="设为默认配置" />
        </div>
        <p v-if="dialogTestMessage" class="field-hint" role="status">{{ dialogTestMessage }}</p>
        <div class="dialog-actions">
          <UiButton
            kind="default"
            :loading="dialogTesting"
            :disabled="!canTestFromEditor"
            @click="testFromEditor"
          >
            测试连接
          </UiButton>
          <UiButton kind="default" :disabled="busy || dialogTesting" @click="editorOpen = false">
            取消
          </UiButton>
          <UiButton
            kind="primary"
            html-type="submit"
            :loading="busy"
            :disabled="busy || dialogTesting"
          >
            保存配置
          </UiButton>
        </div>
      </form>
    </AppDialog>

    <AppDialog
      v-if="deleting"
      title="删除 AI 配置"
      :busy="busy"
      @close="deleting = null"
    >
      <div class="modal-body">
        <p>确定删除「{{ deleting.name }}」及其保存的凭据吗？此操作不可恢复。</p>
        <div class="dialog-actions">
          <UiButton kind="default" :disabled="busy" @click="deleting = null">取消</UiButton>
          <UiButton kind="danger" :loading="busy" :disabled="busy" @click="confirmDelete">
            删除
          </UiButton>
        </div>
      </div>
    </AppDialog>
  </section>
</template>

<style scoped>
.ai-settings {
  display: grid;
  gap: 4px;
}
.ai-settings > .page-heading {
  margin-bottom: 8px;
}
.ai-main.panel,
.ai-side.panel,
.ai-providers.panel {
  padding: 20px 22px;
}
.ai-tabs {
  display: flex;
  gap: 8px;
  margin: 0 0 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent);
}
.ai-tab {
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  padding: 8px 12px;
  border-radius: 8px;
  cursor: pointer;
  opacity: 0.72;
}
.ai-tab.active {
  opacity: 1;
  background: color-mix(in srgb, var(--accent, #065f46) 12%, transparent);
  color: var(--text, #172235);
  font-weight: 600;
  box-shadow: inset 0 -2px var(--accent, #065f46);
}
.ai-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(240px, 0.8fr);
  gap: 14px;
  align-items: start;
}
.ai-section-head,
.ai-profile-top,
.ai-active-actions,
.ai-profile-actions,
.ai-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}
.ai-section-head h2,
.ai-providers h2,
.ai-side h2 {
  margin: 0 0 4px;
  font-size: 1.15rem;
}
.ai-section-head p,
.ai-providers > .ai-section-head p {
  margin: 0;
  opacity: 0.72;
}
.ai-active {
  margin: 16px 0;
  padding: 16px 18px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent, #065f46) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent, #065f46) 18%, transparent);
}
.ai-active.empty {
  background: color-mix(in srgb, currentColor 4%, transparent);
  border-color: color-mix(in srgb, currentColor 10%, transparent);
}
.ai-active-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text, #172235);
  margin-bottom: 6px;
}
.ai-active strong {
  font-size: 1.15rem;
}
.ai-active p {
  margin: 6px 0 0;
}
.ai-toolbar {
  margin-bottom: 14px;
}
.ai-toolbar > :first-child {
  flex: 1 1 240px;
  min-width: 200px;
}
.ai-profile-grid,
.ai-provider-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}
.ai-profile-card,
.ai-provider-card,
.ai-pref-block {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  background: color-mix(in srgb, currentColor 3%, transparent);
}
.ai-profile-card.active {
  border-color: color-mix(in srgb, var(--accent, #065f46) 40%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent, #065f46) 18%, transparent);
}
.ai-profile-card h3,
.ai-provider-card h3 {
  margin: 0 0 2px;
  font-size: 1rem;
}
.ai-profile-card p,
.ai-provider-card p {
  margin: 0;
  opacity: 0.72;
  font-size: 0.92rem;
}
.ai-profile-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.ai-profile-meta {
  display: grid;
  gap: 8px;
  margin: 12px 0;
}
.ai-profile-meta dt {
  font-size: 12px;
  opacity: 0.65;
}
.ai-profile-meta dd {
  margin: 2px 0 0;
  word-break: break-all;
  font-size: 0.92rem;
}
.ai-side {
  display: grid;
  gap: 12px;
  align-content: start;
}
.ai-empty {
  display: grid;
  gap: 12px;
  justify-items: start;
  padding: 24px 4px 8px;
}
.ai-lock-note {
  margin-top: 16px;
}
.ai-editor {
  display: grid;
  gap: 12px;
}
.ai-model-row {
  display: flex;
  gap: 10px;
  align-items: center;
}
.ai-model-row > :first-child {
  flex: 1 1 auto;
  min-width: 0;
}
@media (max-width: 960px) {
  .ai-layout {
    grid-template-columns: 1fr;
  }
}
</style>
