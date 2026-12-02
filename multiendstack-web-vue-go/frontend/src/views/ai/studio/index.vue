<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  api,
  type AiCallView,
  type AiKnowledgeView,
  type AiPromptView,
  type AiStudioToolView,
} from '@/api';
import { reportError } from '@/utils/feedback';
import { admin } from '@/store/session';
import { features } from '@/config/features';
import { UiAlert, UiButton, UiInput, UiTable, UiTextarea } from '@/ui';
import AppDialog from '@/components/AppDialog.vue';

type TabKey = 'prompts' | 'knowledge' | 'calls' | 'tools';

const tab = ref<TabKey>('prompts');
const error = ref('');
const loading = ref(false);
const prompts = ref<AiPromptView[]>([]);
const knowledge = ref<AiKnowledgeView[]>([]);
const calls = ref<AiCallView[]>([]);
const callsTotal = ref(0);
const callsPage = ref(1);
const callsSize = 20;
const tools = ref<AiStudioToolView[]>([]);

const promptEditorOpen = ref(false);
const editingPromptId = ref<number | null>(null);
const deletingPrompt = ref<AiPromptView | null>(null);
const promptForm = reactive({ name: '', content: '', variablesJson: '{}' });
const promptBusy = ref(false);

const knowledgeForm = reactive({ name: '', sourceUri: '', note: '' });
const deletingKnowledge = ref<AiKnowledgeView | null>(null);
const knowledgeBusy = ref(false);

const canWrite = computed(() => admin.can('ai:write'));

function resetPromptForm() {
  promptForm.name = '';
  promptForm.content = '';
  promptForm.variablesJson = '{}';
}

async function loadPrompts() {
  loading.value = true;
  error.value = '';
  try {
    prompts.value = (await api.aiStudioPrompts()).items;
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    loading.value = false;
  }
}

async function loadKnowledge() {
  loading.value = true;
  error.value = '';
  try {
    knowledge.value = (await api.aiStudioKnowledge()).items;
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    loading.value = false;
  }
}

async function loadCalls(page = callsPage.value) {
  loading.value = true;
  error.value = '';
  try {
    const result = await api.aiStudioCalls(page, callsSize);
    calls.value = result.items;
    callsTotal.value = result.total;
    callsPage.value = result.page;
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    loading.value = false;
  }
}

async function loadTools() {
  loading.value = true;
  error.value = '';
  try {
    tools.value = (await api.aiStudioTools()).items;
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    loading.value = false;
  }
}

async function switchTab(next: TabKey) {
  tab.value = next;
  if (next === 'prompts') await loadPrompts();
  if (next === 'knowledge') await loadKnowledge();
  if (next === 'calls') await loadCalls(1);
  if (next === 'tools') await loadTools();
}

function openPromptEditor(row?: AiPromptView) {
  editingPromptId.value = row?.id ?? null;
  if (row) {
    promptForm.name = row.name;
    promptForm.content = row.content;
    promptForm.variablesJson = row.variablesJson;
  } else {
    resetPromptForm();
  }
  promptEditorOpen.value = true;
}

async function savePrompt() {
  if (!canWrite.value) return;
  promptBusy.value = true;
  error.value = '';
  try {
    const body = {
      name: promptForm.name.trim(),
      content: promptForm.content,
      variablesJson: promptForm.variablesJson.trim() || '{}',
    };
    if (editingPromptId.value === null) {
      await api.createAiStudioPrompt(body);
    } else {
      await api.saveAiStudioPrompt(editingPromptId.value, body);
    }
    promptEditorOpen.value = false;
    await loadPrompts();
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    promptBusy.value = false;
  }
}

async function removePrompt() {
  if (!deletingPrompt.value || !canWrite.value) return;
  promptBusy.value = true;
  error.value = '';
  try {
    await api.deleteAiStudioPrompt(deletingPrompt.value.id);
    deletingPrompt.value = null;
    await loadPrompts();
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    promptBusy.value = false;
  }
}

async function addKnowledge() {
  if (!canWrite.value) return;
  knowledgeBusy.value = true;
  error.value = '';
  try {
    await api.createAiStudioKnowledge({
      name: knowledgeForm.name.trim(),
      sourceUri: knowledgeForm.sourceUri.trim(),
      note: knowledgeForm.note.trim(),
    });
    knowledgeForm.name = '';
    knowledgeForm.sourceUri = '';
    knowledgeForm.note = '';
    await loadKnowledge();
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    knowledgeBusy.value = false;
  }
}

async function removeKnowledge() {
  if (!deletingKnowledge.value || !canWrite.value) return;
  knowledgeBusy.value = true;
  error.value = '';
  try {
    await api.deleteAiStudioKnowledge(deletingKnowledge.value.id);
    deletingKnowledge.value = null;
    await loadKnowledge();
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    knowledgeBusy.value = false;
  }
}

onMounted(() => {
  if (features.aiStudio) void loadPrompts();
});
</script>

<template>
  <section>
    <header class="page-heading">
      <h1>AI Studio</h1>
      <p>Prompt 模板、知识库挂载、调用审计与 Tool 目录（复用 AI 配置凭证，不替代模型设置）。</p>
    </header>
    <UiAlert v-if="!features.aiStudio" type="warning">
      特性开关未开启。请设置 `VITE_FEATURE_AI_STUDIO=true` 与后端 `MULTIENDSTACK_FEATURE_AI_STUDIO=true` 后重新构建或重启。
    </UiAlert>
    <template v-else>
      <div class="toolbar" role="tablist">
        <UiButton :kind="tab === 'prompts' ? 'primary' : 'text'" @click="switchTab('prompts')">Prompt 模板</UiButton>
        <UiButton :kind="tab === 'knowledge' ? 'primary' : 'text'" @click="switchTab('knowledge')">知识库挂载</UiButton>
        <UiButton :kind="tab === 'calls' ? 'primary' : 'text'" @click="switchTab('calls')">调用审计</UiButton>
        <UiButton :kind="tab === 'tools' ? 'primary' : 'text'" @click="switchTab('tools')">Tool 目录</UiButton>
      </div>
<div v-if="loading" class="status-line" role="status">正在加载…</div>

      <section v-if="tab === 'prompts'" class="panel">
        <div class="toolbar">
          <UiButton v-if="canWrite" kind="primary" @click="openPromptEditor()">新建模板</UiButton>
          <UiAlert v-else type="warning">缺少 ai:write 权限，仅可查看</UiAlert>
        </div>
        <div v-for="item in prompts" :key="item.id" class="audit-row">
          <strong>{{ item.name }}</strong>
          <time>{{ item.updatedAt }}</time>
          <UiButton kind="text" @click="openPromptEditor(item)">编辑</UiButton>
          <UiButton v-if="canWrite" kind="text" @click="deletingPrompt = item">删除</UiButton>
        </div>
        <div v-if="!prompts.length && !loading" class="empty">暂无 Prompt 模板</div>
      </section>

      <section v-else-if="tab === 'knowledge'" class="panel">
        <form v-if="canWrite" class="form-grid" @submit.prevent="addKnowledge">
          <label class="field"><span>名称</span><UiInput v-model="knowledgeForm.name" aria-label="知识库名称" :disabled="knowledgeBusy" /></label>
          <label class="field"><span>来源 URI</span><UiInput v-model="knowledgeForm.sourceUri" aria-label="来源 URI" :disabled="knowledgeBusy" /></label>
          <label class="field wide"><span>备注</span><UiInput v-model="knowledgeForm.note" aria-label="备注" :disabled="knowledgeBusy" /></label>
          <UiButton html-type="submit" kind="primary" :loading="knowledgeBusy" :disabled="knowledgeBusy">添加挂载</UiButton>
        </form>
        <div v-for="item in knowledge" :key="item.id" class="audit-row">
          <strong>{{ item.name }}</strong>
          <span>{{ item.sourceUri }}</span>
          <span class="tag">{{ item.note || '—' }}</span>
          <time>{{ item.updatedAt }}</time>
          <UiButton v-if="canWrite" kind="text" @click="deletingKnowledge = item">删除</UiButton>
        </div>
        <div v-if="!knowledge.length && !loading" class="empty">暂无知识库挂载</div>
      </section>

      <section v-else-if="tab === 'calls'" class="panel">
        <UiTable
          :columns="[
            { key: 'model', title: '模型' },
            { key: 'status', title: '状态' },
            { key: 'latencyMs', title: '延迟(ms)' },
            { key: 'errorMessage', title: '错误' },
            { key: 'createdAt', title: '时间' },
          ]"
          :rows="calls"
        />
        <div class="toolbar">
          <span>共 {{ callsTotal }} 条</span>
          <UiButton :disabled="callsPage <= 1" @click="loadCalls(callsPage - 1)">上一页</UiButton>
          <UiButton :disabled="callsPage * callsSize >= callsTotal" @click="loadCalls(callsPage + 1)">下一页</UiButton>
        </div>
      </section>

      <section v-else class="panel">
        <div v-for="tool in tools" :key="tool.name" class="audit-row">
          <strong>{{ tool.name }}</strong>
          <span>{{ tool.description }}</span>
          <pre class="code-block">{{ tool.parametersJson }}</pre>
        </div>
        <div v-if="!tools.length && !loading" class="empty">Tool 目录为空或未启用后端特性</div>
      </section>
    </template>

    <AppDialog
      v-if="promptEditorOpen"
      :title="editingPromptId === null ? '新建 Prompt' : '编辑 Prompt'"
      :busy="promptBusy"
      @close="promptEditorOpen = false"
    >
      <form @submit.prevent="savePrompt">
        <div class="modal-body">
          <label class="field"><span>名称</span><UiInput v-model="promptForm.name" aria-label="名称" :disabled="promptBusy" /></label>
          <label class="field wide"><span>内容</span><UiTextarea v-model="promptForm.content" aria-label="内容" :disabled="promptBusy" :rows="8" /></label>
          <label class="field wide"><span>variablesJson</span><UiTextarea v-model="promptForm.variablesJson" aria-label="variablesJson" :disabled="promptBusy" :rows="4" /></label>
        </div>
        <footer class="modal-foot">
          <UiButton :disabled="promptBusy" @click="promptEditorOpen = false">取消</UiButton>
          <UiButton html-type="submit" kind="primary" :loading="promptBusy" :disabled="promptBusy || !canWrite">保存</UiButton>
        </footer>
      </form>
    </AppDialog>

    <AppDialog v-if="deletingPrompt" title="删除 Prompt" :busy="promptBusy" @close="deletingPrompt = null">
      <div class="modal-body"><p>确认删除「{{ deletingPrompt.name }}」？</p></div>
      <footer class="modal-foot">
        <UiButton :disabled="promptBusy" @click="deletingPrompt = null">取消</UiButton>
        <UiButton kind="danger" :loading="promptBusy" :disabled="promptBusy" @click="removePrompt">确认删除</UiButton>
      </footer>
    </AppDialog>

    <AppDialog v-if="deletingKnowledge" title="删除知识库挂载" :busy="knowledgeBusy" @close="deletingKnowledge = null">
      <div class="modal-body"><p>确认删除「{{ deletingKnowledge.name }}」？</p></div>
      <footer class="modal-foot">
        <UiButton :disabled="knowledgeBusy" @click="deletingKnowledge = null">取消</UiButton>
        <UiButton kind="danger" :loading="knowledgeBusy" :disabled="knowledgeBusy" @click="removeKnowledge">确认删除</UiButton>
      </footer>
    </AppDialog>
  </section>
</template>