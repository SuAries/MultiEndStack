import { useEffect, useState } from 'react';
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
import { UiAlert, UiButton, UiInput, UiTextarea } from '@/ui';
import { AppDialog } from '@/components/AppDialog';

type Tab = 'prompts' | 'knowledge' | 'calls' | 'tools';

export function AiStudioPage() {
  const [tab, setTab] = useState<Tab>('prompts');
  const [loading, setLoading] = useState(false);
  const [prompts, setPrompts] = useState<AiPromptView[]>([]);
  const [knowledge, setKnowledge] = useState<AiKnowledgeView[]>([]);
  const [calls, setCalls] = useState<AiCallView[]>([]);
  const [callsTotal, setCallsTotal] = useState(0);
  const [callsPage, setCallsPage] = useState(1);
  const [tools, setTools] = useState<AiStudioToolView[]>([]);
  const callsSize = 20;

  const [promptEditorOpen, setPromptEditorOpen] = useState(false);
  const [editingPromptId, setEditingPromptId] = useState<number | null>(null);
  const [deletingPrompt, setDeletingPrompt] = useState<AiPromptView | null>(null);
  const [promptForm, setPromptForm] = useState({ name: '', content: '', variablesJson: '{}' });
  const [promptBusy, setPromptBusy] = useState(false);

  const [knowledgeForm, setKnowledgeForm] = useState({ name: '', sourceUri: '', note: '' });
  const [deletingKnowledge, setDeletingKnowledge] = useState<AiKnowledgeView | null>(null);
  const [knowledgeBusy, setKnowledgeBusy] = useState(false);

  const canWrite = admin.can('ai:write');

  async function loadPrompts() {
    setLoading(true);
    try {
      setPrompts((await api.aiStudioPrompts()).items);
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  async function loadKnowledge() {
    setLoading(true);
    try {
      setKnowledge((await api.aiStudioKnowledge()).items);
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  async function loadCalls(page = 1) {
    setLoading(true);
    try {
      const result = await api.aiStudioCalls(page, callsSize);
      setCalls(result.items);
      setCallsTotal(result.total);
      setCallsPage(result.page);
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  async function loadTools() {
    setLoading(true);
    try {
      setTools((await api.aiStudioTools()).items);
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  async function switchTab(next: Tab) {
    setTab(next);
    if (next === 'prompts') await loadPrompts();
    if (next === 'knowledge') await loadKnowledge();
    if (next === 'calls') await loadCalls(1);
    if (next === 'tools') await loadTools();
  }

  function openPromptEditor(row?: AiPromptView) {
    setEditingPromptId(row?.id ?? null);
    setPromptForm(
      row
        ? { name: row.name, content: row.content, variablesJson: row.variablesJson }
        : { name: '', content: '', variablesJson: '{}' },
    );
    setPromptEditorOpen(true);
  }

  async function savePrompt() {
    if (!canWrite) return;
    setPromptBusy(true);
    try {
      const body = {
        name: promptForm.name.trim(),
        content: promptForm.content,
        variablesJson: promptForm.variablesJson.trim() || '{}',
      };
      if (editingPromptId === null) await api.createAiStudioPrompt(body);
      else await api.saveAiStudioPrompt(editingPromptId, body);
      setPromptEditorOpen(false);
      await loadPrompts();
    } catch (cause) {
      reportError(cause);
    } finally {
      setPromptBusy(false);
    }
  }

  async function removePrompt() {
    if (!deletingPrompt || !canWrite) return;
    setPromptBusy(true);
    try {
      await api.deleteAiStudioPrompt(deletingPrompt.id);
      setDeletingPrompt(null);
      await loadPrompts();
    } catch (cause) {
      reportError(cause);
    } finally {
      setPromptBusy(false);
    }
  }

  async function addKnowledge() {
    if (!canWrite) return;
    setKnowledgeBusy(true);
    try {
      await api.createAiStudioKnowledge({
        name: knowledgeForm.name.trim(),
        sourceUri: knowledgeForm.sourceUri.trim(),
        note: knowledgeForm.note.trim(),
      });
      setKnowledgeForm({ name: '', sourceUri: '', note: '' });
      await loadKnowledge();
    } catch (cause) {
      reportError(cause);
    } finally {
      setKnowledgeBusy(false);
    }
  }

  async function removeKnowledge() {
    if (!deletingKnowledge || !canWrite) return;
    setKnowledgeBusy(true);
    try {
      await api.deleteAiStudioKnowledge(deletingKnowledge.id);
      setDeletingKnowledge(null);
      await loadKnowledge();
    } catch (cause) {
      reportError(cause);
    } finally {
      setKnowledgeBusy(false);
    }
  }

  useEffect(() => {
    if (features.aiStudio) void loadPrompts();
  }, []);

  if (!features.aiStudio) {
    return (
      <section>
        <header className="page-heading">
          <h1>AI Studio</h1>
        </header>
        <UiAlert type="warning">
          特性开关未开启。请设置 VITE_FEATURE_AI_STUDIO=true 与后端 MULTIENDSTACK_FEATURE_AI_STUDIO=true。
        </UiAlert>
      </section>
    );
  }

  return (
    <section>
      <header className="page-heading">
        <h1>AI Studio</h1>
        <p>Prompt 模板、知识库挂载、调用审计与 Tool 目录（复用 AI 配置凭证，不替代模型设置）。</p>
      </header>
      <div className="toolbar" role="tablist">
        <UiButton kind={tab === 'prompts' ? 'primary' : 'text'} onClick={() => void switchTab('prompts')}>
          Prompt 模板
        </UiButton>
        <UiButton kind={tab === 'knowledge' ? 'primary' : 'text'} onClick={() => void switchTab('knowledge')}>
          知识库挂载
        </UiButton>
        <UiButton kind={tab === 'calls' ? 'primary' : 'text'} onClick={() => void switchTab('calls')}>
          调用审计
        </UiButton>
        <UiButton kind={tab === 'tools' ? 'primary' : 'text'} onClick={() => void switchTab('tools')}>
          Tool 目录
        </UiButton>
      </div>
{loading && (
        <div className="status-line" role="status">
          正在加载…
        </div>
      )}

      {tab === 'prompts' && (
        <section className="panel">
          <div className="toolbar">
            {canWrite ? (
              <UiButton kind="primary" onClick={() => openPromptEditor()}>
                新建模板
              </UiButton>
            ) : (
              <UiAlert type="warning">缺少 ai:write 权限，仅可查看</UiAlert>
            )}
          </div>
          {prompts.map((item) => (
            <div className="audit-row" key={item.id}>
              <strong>{item.name}</strong>
              <time>{item.updatedAt}</time>
              <UiButton kind="text" onClick={() => openPromptEditor(item)}>
                编辑
              </UiButton>
              {canWrite && (
                <UiButton kind="text" onClick={() => setDeletingPrompt(item)}>
                  删除
                </UiButton>
              )}
            </div>
          ))}
          {!prompts.length && !loading && <div className="empty">暂无 Prompt 模板</div>}
        </section>
      )}

      {tab === 'knowledge' && (
        <section className="panel">
          {canWrite && (
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                void addKnowledge();
              }}
            >
              <label className="field">
                <span>名称</span>
                <UiInput
                  value={knowledgeForm.name}
                  onChange={(value) => setKnowledgeForm((prev) => ({ ...prev, name: value }))}
                  aria-label="知识库名称"
                  disabled={knowledgeBusy}
                />
              </label>
              <label className="field">
                <span>来源 URI</span>
                <UiInput
                  value={knowledgeForm.sourceUri}
                  onChange={(value) => setKnowledgeForm((prev) => ({ ...prev, sourceUri: value }))}
                  aria-label="来源 URI"
                  disabled={knowledgeBusy}
                />
              </label>
              <label className="field wide">
                <span>备注</span>
                <UiInput
                  value={knowledgeForm.note}
                  onChange={(value) => setKnowledgeForm((prev) => ({ ...prev, note: value }))}
                  aria-label="备注"
                  disabled={knowledgeBusy}
                />
              </label>
              <UiButton htmlType="submit" kind="primary" loading={knowledgeBusy} disabled={knowledgeBusy}>
                添加挂载
              </UiButton>
            </form>
          )}
          {knowledge.map((item) => (
            <div className="audit-row" key={item.id}>
              <strong>{item.name}</strong>
              <span>{item.sourceUri}</span>
              <span className="tag">{item.note || '—'}</span>
              <time>{item.updatedAt}</time>
              {canWrite && (
                <UiButton kind="text" onClick={() => setDeletingKnowledge(item)}>
                  删除
                </UiButton>
              )}
            </div>
          ))}
          {!knowledge.length && !loading && <div className="empty">暂无知识库挂载</div>}
        </section>
      )}

      {tab === 'calls' && (
        <section className="panel">
          {calls.map((item) => (
            <div className="audit-row" key={item.id}>
              <strong>{item.model}</strong>
              <span>{item.status}</span>
              <span className="tag">{item.latencyMs} ms</span>
              <span>{item.errorMessage ?? '—'}</span>
              <time>{item.createdAt}</time>
            </div>
          ))}
          <div className="toolbar">
            <span>共 {callsTotal} 条</span>
            <UiButton disabled={callsPage <= 1} onClick={() => void loadCalls(callsPage - 1)}>
              上一页
            </UiButton>
            <UiButton disabled={callsPage * callsSize >= callsTotal} onClick={() => void loadCalls(callsPage + 1)}>
              下一页
            </UiButton>
          </div>
        </section>
      )}

      {tab === 'tools' && (
        <section className="panel">
          {tools.map((tool) => (
            <div className="audit-row" key={tool.name}>
              <strong>{tool.name}</strong>
              <span>{tool.description}</span>
              <pre className="code-block">{tool.parametersJson}</pre>
            </div>
          ))}
          {!tools.length && !loading && <div className="empty">Tool 目录为空或未启用后端特性</div>}
        </section>
      )}

      {promptEditorOpen && (
        <AppDialog
          title={editingPromptId === null ? '新建 Prompt' : '编辑 Prompt'}
          busy={promptBusy}
          onClose={() => setPromptEditorOpen(false)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void savePrompt();
            }}
          >
            <div className="modal-body">
              <label className="field">
                <span>名称</span>
                <UiInput
                  value={promptForm.name}
                  onChange={(value) => setPromptForm((prev) => ({ ...prev, name: value }))}
                  aria-label="名称"
                  disabled={promptBusy}
                />
              </label>
              <label className="field wide">
                <span>内容</span>
                <UiTextarea
                  value={promptForm.content}
                  onChange={(value) => setPromptForm((prev) => ({ ...prev, content: value }))}
                  aria-label="内容"
                  disabled={promptBusy}
                  rows={8}
                />
              </label>
              <label className="field wide">
                <span>variablesJson</span>
                <UiTextarea
                  value={promptForm.variablesJson}
                  onChange={(value) => setPromptForm((prev) => ({ ...prev, variablesJson: value }))}
                  aria-label="variablesJson"
                  disabled={promptBusy}
                  rows={4}
                />
              </label>
            </div>
            <footer className="modal-foot">
              <UiButton disabled={promptBusy} onClick={() => setPromptEditorOpen(false)}>
                取消
              </UiButton>
              <UiButton htmlType="submit" kind="primary" loading={promptBusy} disabled={promptBusy || !canWrite}>
                保存
              </UiButton>
            </footer>
          </form>
        </AppDialog>
      )}

      {deletingPrompt && (
        <AppDialog title="删除 Prompt" busy={promptBusy} onClose={() => setDeletingPrompt(null)}>
          <div className="modal-body">
            <p>确认删除「{deletingPrompt.name}」？</p>
          </div>
          <footer className="modal-foot">
            <UiButton disabled={promptBusy} onClick={() => setDeletingPrompt(null)}>
              取消
            </UiButton>
            <UiButton kind="danger" loading={promptBusy} disabled={promptBusy} onClick={() => void removePrompt()}>
              确认删除
            </UiButton>
          </footer>
        </AppDialog>
      )}

      {deletingKnowledge && (
        <AppDialog title="删除知识库挂载" busy={knowledgeBusy} onClose={() => setDeletingKnowledge(null)}>
          <div className="modal-body">
            <p>确认删除「{deletingKnowledge.name}」？</p>
          </div>
          <footer className="modal-foot">
            <UiButton disabled={knowledgeBusy} onClick={() => setDeletingKnowledge(null)}>
              取消
            </UiButton>
            <UiButton kind="danger" loading={knowledgeBusy} disabled={knowledgeBusy} onClick={() => void removeKnowledge()}>
              确认删除
            </UiButton>
          </footer>
        </AppDialog>
      )}
    </section>
  );
}