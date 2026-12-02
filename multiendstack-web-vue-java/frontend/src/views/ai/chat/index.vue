<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import {
  AI_CHAT_STYLES,
  DEFAULT_AI_CHAT_STYLE,
  api,
  findAiChatStyle,
  type AiChatStyleId,
  type AiChatTurn,
  type AiProfile,
} from '@/api';
import { reportError } from '@/utils/feedback';
import { findAiProvider } from '@/api/ai-providers';
import {
  loadAiChatMemory,
  saveAiChatMemory,
  type AiChatOutputMode,
} from '@/utils/ai-chat-memory';
import { pinChatListToBottom } from '@/utils/ai-chat-scroll';
import { renderMarkdown } from '@/utils/markdown';
import { admin } from '@/store/session';
import AppDialog from '@/components/AppDialog.vue';
import { UiButton, UiEmpty, UiSelect, UiSpin, UiTextarea } from '@/ui';

const route = useRoute();

interface ChatMessage extends AiChatTurn {
  id: number;
  pending?: boolean;
}

const profiles = ref<AiProfile[]>([]);
const selectedProfileId = ref<number | null>(null);
const chatStyle = ref<AiChatStyleId>(DEFAULT_AI_CHAT_STYLE);
const outputMode = ref<AiChatOutputMode>('normal');
const stylePickerOpen = ref(false);
const loading = ref(true);
const sending = ref(false);
const draft = ref('');
const messages = ref<ChatMessage[]>([]);
const listRef = ref<HTMLElement | null>(null);
let sequence = 0;
let hydrated = false;
let requestAbort: AbortController | null = null;
let stopPin: (() => void) | null = null;

const userId = computed(() => admin.getSnapshot().user?.id ?? '');
const canRead = computed(() => admin.can('ai:read'));
const enabledProfiles = computed(() => profiles.value.filter((item) => item.enabled));
const profileOptions = computed(() =>
  enabledProfiles.value.map((item) => ({
    label: `${item.name} · ${item.model}`,
    value: String(item.id),
  })),
);
const currentProfile = computed(
  () =>
    enabledProfiles.value.find((item) => item.id === selectedProfileId.value) ??
    enabledProfiles.value[0] ??
    null,
);
const currentStyle = computed(() => findAiChatStyle(chatStyle.value));

function persist() {
  if (!hydrated || !userId.value) return;
  saveAiChatMemory(userId.value, {
    messages: messages.value,
    selectedProfileId: selectedProfileId.value,
    draft: draft.value,
    nextId: sequence + 1,
    chatStyle: chatStyle.value,
    outputMode: outputMode.value,
  });
}

function restoreMemory() {
  if (!userId.value) return;
  const memory = loadAiChatMemory(userId.value);
  messages.value = memory.messages.map((item) => ({ ...item }));
  draft.value = memory.draft;
  chatStyle.value = memory.chatStyle;
  outputMode.value = memory.outputMode;
  sequence = Math.max(0, memory.nextId - 1);
  if (memory.selectedProfileId != null) {
    selectedProfileId.value = memory.selectedProfileId;
  }
}

async function load() {
  loading.value = true;
  try {
    restoreMemory();
    const data = await api.aiProfiles();
    profiles.value = data.profiles;
    const savedStillValid =
      selectedProfileId.value != null &&
      data.profiles.some((item) => item.id === selectedProfileId.value && item.enabled);
    if (!savedStillValid) {
      const preferred =
        data.profiles.find((item) => item.id === data.activeProfileId && item.enabled) ??
        data.profiles.find((item) => item.enabled && item.isDefault) ??
        data.profiles.find((item) => item.enabled) ??
        null;
      selectedProfileId.value = preferred?.id ?? null;
    }
    hydrated = true;
    persist();
  } catch (cause) {
    reportError(cause);
  } finally {
    loading.value = false;
    void scrollToBottom();
  }
}

async function scrollToBottom() {
  await nextTick();
  stopPin?.();
  stopPin = pinChatListToBottom(listRef.value);
}

function setOutputMode(mode: AiChatOutputMode) {
  if (sending.value || outputMode.value === mode) return;
  outputMode.value = mode;
  persist();
}

function patchPending(pendingId: number, content: string, pending = true) {
  messages.value = messages.value.map((item) =>
    item.id === pendingId ? { id: pendingId, role: 'assistant', content, pending } : item,
  );
}

async function send() {
  if (!canRead.value || sending.value) return;
  const text = draft.value.trim();
  if (!text) return;
  if (!currentProfile.value) {
    reportError('请先在 AI 接口设置中配置并启用模型');
    return;
  }
  const historyMessages = messages.value;
  const history: AiChatTurn[] = historyMessages
    .filter((item) => !item.pending)
    .map((item) => ({ role: item.role, content: item.content }));
  const userMessage: ChatMessage = { id: ++sequence, role: 'user', content: text };
  const pending: ChatMessage = {
    id: ++sequence,
    role: 'assistant',
    content: '正在思考…',
    pending: true,
  };
  persist();
  messages.value = [...messages.value, userMessage, pending];
  draft.value = '';
  sending.value = true;
  void scrollToBottom();
  const request = {
    message: text,
    profileId: currentProfile.value.id,
    history,
  };
  const controller = new AbortController();
  requestAbort = controller;
  let assembled = '';
  try {
    if (outputMode.value === 'stream') {
      const result = await api.aiChatStream(request, {
        signal: controller.signal,
        onFallback: () => patchPending(pending.id, '流式输出中断，正在改用普通输出…'),
        onDelta: (chunk) => {
          assembled += chunk;
          patchPending(pending.id, assembled);
          void scrollToBottom();
        },
      });
      patchPending(pending.id, result.reply, false);
    } else {
      const result = await api.aiChat(request, controller.signal);
      patchPending(pending.id, result.reply, false);
    }
  } catch (cause) {
    if (controller.signal.aborted) return;
    if (assembled.trim()) {
      patchPending(pending.id, assembled.trim(), false);
    } else {
      messages.value = historyMessages;
      draft.value = text;
      reportError(cause);
    }
  } finally {
    requestAbort = null;
    sending.value = false;
    if (!controller.signal.aborted) persist();
    void scrollToBottom();
  }
}

function clearChat() {
  if (sending.value) return;
  messages.value = [];
  persist();
}

function onProfileChange(value: string) {
  selectedProfileId.value = value ? Number(value) : null;
  persist();
}

function pickStyle(id: AiChatStyleId) {
  chatStyle.value = id;
  stylePickerOpen.value = false;
  persist();
}

watch(draft, () => {
  if (!sending.value) persist();
});

onMounted(() => {
  void load();
});

onActivated(() => {
  void scrollToBottom();
});

onDeactivated(() => {
  stopPin?.();
  stopPin = null;
});

watch(
  () => route.path,
  (path) => {
    if (path === '/ai/chat') void scrollToBottom();
  },
);

onBeforeUnmount(() => {
  requestAbort?.abort();
  stopPin?.();
  stopPin = null;
});
</script>
<template>
  <section class="ai-chat">
    <header class="page-heading">
      <h1>AI 对话</h1>
      <p>使用已配置的 AI 接口进行多轮对话。可切换普通/流式输出与 Chat 风格；对话会保留在本机。</p>
    </header>

    <div v-if="loading" class="status-line" role="status">
      <UiSpin /> 正在加载 AI 配置…
    </div>

    <UiEmpty v-else-if="!enabledProfiles.length" description="还没有可用的 AI 配置">
      <p class="field-hint">请先到 AI 接口设置中新增并启用至少一个配置，再回来对话。</p>
      <RouterLink class="ai-chat-link" to="/ai/settings">前往 AI 接口设置</RouterLink>
    </UiEmpty>

    <div v-else class="ai-chat-shell panel" :data-chat-style="chatStyle">
      <header class="ai-chat-toolbar">
        <label class="field ai-chat-profile">
          <span>当前模型</span>
          <UiSelect
            :model-value="selectedProfileId == null ? '' : String(selectedProfileId)"
            aria-label="选择 AI 配置"
            :options="profileOptions"
            :disabled="sending"
            @update:model-value="onProfileChange"
          />
        </label>
        <div class="ai-chat-meta" v-if="currentProfile">
          <span class="tag">{{ findAiProvider(currentProfile.providerId).name }}</span>
          <span class="field-hint">{{ currentProfile.model }}</span>
          <span class="tag">{{ currentStyle.label }}</span>
        </div>
        <div class="ai-chat-style-actions">
          <UiButton kind="default" :disabled="sending" @click="stylePickerOpen = true">
            切换 Chat 风格
          </UiButton>
          <UiButton kind="default" :disabled="sending || !messages.length" @click="clearChat">
            清空对话
          </UiButton>
        </div>
      </header>

      <div ref="listRef" class="ai-chat-list" aria-live="polite">
        <p v-if="!messages.length" class="ai-chat-placeholder">
          从下方输入问题开始对话。系统会附带当前配置的系统提示词。
        </p>
        <article
          v-for="item in messages"
          :key="item.id"
          class="ai-chat-bubble"
          :data-role="item.role"
          :data-pending="item.pending ? 'true' : 'false'"
        >
          <header>{{ item.role === 'user' ? '我' : '助手' }}</header>
          <div
            v-if="item.role === 'assistant' && !item.pending"
            class="ai-chat-markdown"
            v-html="renderMarkdown(item.content)"
          />
          <p v-else>{{ item.content }}</p>
        </article>
      </div>

      <form class="ai-chat-composer" @submit.prevent="send">
        <UiTextarea
          v-model="draft"
          :rows="3"
          aria-label="对话输入"
          placeholder="输入消息，Enter 发送（Shift+Enter 换行可在输入框内完成）"
          :disabled="sending"
          @keydown.enter.exact.prevent="send"
        />
        <div class="ai-chat-actions">
          <div class="ai-chat-actions-left">
            <div class="ai-chat-output-mode" role="group" aria-label="输出模式">
              <button
                type="button"
                :data-active="outputMode === 'normal' ? 'true' : 'false'"
                :aria-pressed="outputMode === 'normal'"
                :disabled="sending"
                @click="setOutputMode('normal')"
              >
                普通输出
              </button>
              <button
                type="button"
                :data-active="outputMode === 'stream' ? 'true' : 'false'"
                :aria-pressed="outputMode === 'stream'"
                :disabled="sending"
                @click="setOutputMode('stream')"
              >
                流式输出
              </button>
            </div>
            <RouterLink class="field-hint" to="/ai/settings">管理接口配置</RouterLink>
          </div>
          <UiButton kind="primary" html-type="submit" :loading="sending" :disabled="sending || !draft.trim()">
            发送
          </UiButton>
        </div>
      </form>
    </div>

    <AppDialog
      v-if="stylePickerOpen"
      title="选择 Chat 风格"
      class="ai-chat-style-dialog"
      width="720px"
      @close="stylePickerOpen = false"
    >
      <p class="field-hint">风格来自 vue-pure-admin ChatAI 示例的视觉迁移，仅影响本页外观，不影响模型与记忆。</p>
      <div class="ai-chat-style-grid" role="listbox" aria-label="Chat 风格列表">
        <button
          v-for="item in AI_CHAT_STYLES"
          :key="item.id"
          type="button"
          class="ai-chat-style-card"
          role="option"
          :aria-selected="chatStyle === item.id"
          :data-active="chatStyle === item.id ? 'true' : 'false'"
          @click="pickStyle(item.id)"
        >
          <div
            class="ai-chat-style-preview"
            :style="{
              '--preview-canvas': item.preview.canvas,
              '--preview-user': item.preview.user,
              '--preview-assistant': item.preview.assistant,
              '--preview-user-ink':
                item.id === 'bing' ||
                item.id === 'imessage' ||
                item.id === 'blue' ||
                item.id === 'lofi' ||
                item.id === 'red' ||
                item.id === 'dark'
                  ? '#fff'
                  : '#111',
            }"
          >
            <span data-role="assistant">助手预览</span>
            <span data-role="user">我的消息</span>
          </div>
          <strong>{{ item.label }}</strong>
          <p>{{ item.description }}</p>
        </button>
      </div>
      <footer class="dialog-actions">
        <UiButton kind="default" @click="stylePickerOpen = false">关闭</UiButton>
      </footer>
    </AppDialog>
  </section>
</template>
