import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  api,
  type AiProfile,
  type AiProfileInput,
} from '@/api';
import { reportError, reportSuccess } from '@/utils/feedback';
import { emptyAiProfileInput, normalizeBaseUrl } from '@/api/ai-config';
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
import { AppDialog } from '@/components/AppDialog';

type TabKey = 'config' | 'providers';

export function AiSettingsPage() {
  const [tab, setTab] = useState<TabKey>('config');
  const [profiles, setProfiles] = useState<AiProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [environmentFilter, setEnvironmentFilter] = useState<AiEnvironmentTag | ''>('');
  const [testingIds, setTestingIds] = useState<Set<number>>(new Set());
  const [testMessages, setTestMessages] = useState<Record<number, string>>({});
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<AiProfile | null>(null);
  const [form, setForm] = useState<AiProfileInput>(emptyAiProfileInput());
  const [modelSuggestions, setModelSuggestions] = useState<string[]>([]);
  const [probing, setProbing] = useState(false);
  const [probeMessage, setProbeMessage] = useState('');
  const [dialogTesting, setDialogTesting] = useState(false);
  const [dialogTestMessage, setDialogTestMessage] = useState('');
  const canWrite = admin.can('ai:write');
  const canTestFromEditor = useMemo(() => {
    if (!canWrite || dialogTesting || busy) return false;
    if (form.clearApiKey) return !!form.apiKey?.trim();
    if (form.apiKey?.trim()) return !!normalizeBaseUrl(form.baseUrl);
    if (editingId != null) {
      return !!profiles.find((item) => item.id === editingId)?.hasApiKey;
    }
    return false;
  }, [canWrite, dialogTesting, busy, form.clearApiKey, form.apiKey, form.baseUrl, editingId, profiles]);
  const modelOptions = useMemo(
    () => modelSuggestions.map((item) => ({ label: item, value: item })),
    [modelSuggestions],
  );

  function seedModelSuggestions(providerId: string, currentModel?: string) {
    const items = suggestedModelsFor(providerId);
    if (currentModel?.trim() && !items.includes(currentModel.trim())) {
      items.unshift(currentModel.trim());
    }
    setModelSuggestions(items);
    setProbeMessage(
      items.length
        ? '可先从下拉选择常用模型，填写 API Key 后可拉取远端完整列表'
        : '填写 API Key 后可拉取远端模型列表',
    );
  }

  const activeProfile = useMemo(
    () => profiles.find((item) => item.id === activeProfileId) ?? null,
    [profiles, activeProfileId],
  );
  const enabledCount = profiles.filter((item) => item.enabled).length;
  const filteredProfiles = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return profiles.filter((item) => {
      if (environmentFilter && item.environmentTag !== environmentFilter) return false;
      if (!keyword) return true;
      const provider = findAiProvider(item.providerId).name.toLowerCase();
      return (
        item.name.toLowerCase().includes(keyword) ||
        provider.includes(keyword) ||
        item.model.toLowerCase().includes(keyword) ||
        item.baseUrl.toLowerCase().includes(keyword)
      );
    });
  }, [profiles, search, environmentFilter]);

  const providerOptions = AI_PROVIDER_PRESETS.map((item) => ({
    label: item.name,
    value: item.providerId,
  }));
  const environmentOptions = AI_ENVIRONMENT_TAGS.map((item) => ({
    label: item.label,
    value: item.value,
  }));

  async function load() {
    setLoading(true);
    try {
      const data = await api.aiProfiles();
      setProfiles(data.profiles);
      setActiveProfileId(data.activeProfileId);
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function openCreate(providerId?: string) {
    if (!canWrite) return;
    const preset = findAiProvider(providerId ?? 'openai');
    setEditingId(null);
    setDialogTestMessage('');
    setForm({
      ...emptyAiProfileInput(preset.providerId),
      name: preset.name,
      baseUrl: preset.baseUrl,
      model: preset.model,
    });
    seedModelSuggestions(preset.providerId, preset.model);
    setEditorOpen(true);
    setTab('config');
  }

  function openEdit(profile: AiProfile) {
    if (!canWrite) return;
    setEditingId(profile.id);
    setDialogTestMessage('');
    setForm({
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
    });
    seedModelSuggestions(profile.providerId, profile.model);
    setEditorOpen(true);
  }

  async function testFromEditor() {
    if (!canTestFromEditor) return;
    setDialogTesting(true);
    setDialogTestMessage('');
    try {
      const result = await api.testAiConnection({
        baseUrl: normalizeBaseUrl(form.baseUrl),
        apiKey: form.apiKey?.trim() || undefined,
        profileId: form.clearApiKey ? null : editingId,
      });
      const message = result.ok
        ? `${result.message}（${result.latencyMs} ms）`
        : result.message;
      setDialogTestMessage(message);
      if (result.ok) reportSuccess(message);
    } catch (cause) {
      setDialogTestMessage(reportError(cause));
    } finally {
      setDialogTesting(false);
    }
  }

  function changeProvider(providerId: string) {
    const preset = findAiProvider(providerId);
    const previous = findAiProvider(form.providerId);
    setForm((current) => {
      const next = {
        ...current,
        providerId,
        baseUrl:
          !current.baseUrl.trim() || current.baseUrl === previous.baseUrl
            ? preset.baseUrl
            : current.baseUrl,
        model:
          !current.model.trim() || current.model === previous.model ? preset.model : current.model,
        name: !current.name.trim() || current.name === previous.name ? preset.name : current.name,
      };
      seedModelSuggestions(providerId, next.model);
      return next;
    });
  }

  async function fetchModels() {
    if (!canWrite) return;
    setProbing(true);
    setProbeMessage('');
    try {
      const result = await api.probeAiModels({
        baseUrl: normalizeBaseUrl(form.baseUrl),
        apiKey: form.apiKey?.trim() || undefined,
        profileId: editingId,
      });
      // After probe, only keep remote models — do not merge local preset defaults.
      const items = [...result.items];
      setModelSuggestions(items);
      setProbeMessage(result.message || (items.length ? `已拉取 ${items.length} 个模型` : '未返回可用模型'));
      if (items.length) {
        setForm((current) => {
          const selected = current.model.trim();
          if (!selected || !items.includes(selected)) {
            return { ...current, model: items[0] };
          }
          return current;
        });
      }
    } catch (cause) {
      reportError(cause);
    } finally {
      setProbing(false);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true);
    try {
      const payload: AiProfileInput = {
        name: form.name.trim(),
        providerId: form.providerId,
        baseUrl: normalizeBaseUrl(form.baseUrl),
        model: form.model.trim(),
        systemPrompt: form.systemPrompt,
        environmentTag: form.environmentTag,
        enabled: form.enabled,
        isDefault: form.isDefault,
        note: form.note.trim(),
        clearApiKey: form.clearApiKey,
      };
      if (form.apiKey?.trim()) payload.apiKey = form.apiKey.trim();
      if (editingId == null) await api.createAiProfile(payload);
      else await api.saveAiProfile(editingId, payload);
      setEditorOpen(false);
      reportSuccess('配置已保存');
      await load();
    } catch (cause) {
      reportError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function activate(profile: AiProfile) {
    if (!canWrite || !profile.enabled) return;
    setBusy(true);
    try {
      const data = await api.setActiveAiProfile({ activeProfileId: profile.id });
      setProfiles(data.profiles);
      setActiveProfileId(data.activeProfileId);
      reportSuccess(`已激活「${profile.name}」`);
    } catch (cause) {
      reportError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function testConnection(profile: AiProfile) {
    if (!canWrite) return;
    setTestingIds((current) => new Set(current).add(profile.id));
    setTestMessages((current) => ({ ...current, [profile.id]: '' }));
    try {
      const result = await api.testAiProfile(profile.id);
      setTestMessages((current) => ({
        ...current,
        [profile.id]: result.ok ? `${result.message}（${result.latencyMs} ms）` : result.message,
      }));
    } catch (cause) {
      setTestMessages((current) => ({ ...current, [profile.id]: reportError(cause) }));
    } finally {
      setTestingIds((current) => {
        const next = new Set(current);
        next.delete(profile.id);
        return next;
      });
    }
  }

  async function confirmDelete() {
    if (!deleting || !canWrite) return;
    setBusy(true);
    try {
      await api.deleteAiProfile(deleting.id);
      reportSuccess(`已删除「${deleting.name}」`);
      setDeleting(null);
      await load();
    } catch (cause) {
      reportError(cause);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ai-settings">
      <header className="page-heading">
        <h1>AI 接口设置</h1>
        <p>参考多配置模型：服务商目录、连接配置与活动配置分离；密钥只保存在服务端，不会回传明文。</p>
      </header>

      <div className="ai-tabs" role="tablist" aria-label="AI 服务分区">
        <button
          type="button"
          role="tab"
          className={`ai-tab${tab === 'config' ? ' active' : ''}`}
          aria-selected={tab === 'config'}
          onClick={() => setTab('config')}
        >
          配置与偏好
        </button>
        <button
          type="button"
          role="tab"
          className={`ai-tab${tab === 'providers' ? ' active' : ''}`}
          aria-selected={tab === 'providers'}
          onClick={() => setTab('providers')}
        >
          服务商
        </button>
      </div>
<UiSpin spinning={loading}>
        {tab === 'config' ? (
          <div className="ai-layout">
            <section className="ai-main panel">
              <div className="ai-section-head">
                <div>
                  <h2>服务配置</h2>
                  <p>
                    {profiles.length} 个配置 · {enabledCount} 个已启用
                  </p>
                </div>
                {canWrite ? (
                  <UiButton kind="primary" disabled={busy} onClick={() => openCreate()}>
                    新建配置
                  </UiButton>
                ) : null}
              </div>

              <div className={`ai-active${activeProfile ? '' : ' empty'}`}>
                <div className="ai-active-label">当前激活</div>
                {activeProfile ? (
                  <>
                    <strong>{activeProfile.name}</strong>
                    <p>
                      {findAiProvider(activeProfile.providerId).name} · {activeProfile.model} ·{' '}
                      {environmentLabel(activeProfile.environmentTag)}
                    </p>
                    <div className="ai-active-actions">
                      <UiButton kind="text" disabled={busy} onClick={() => openEdit(activeProfile)}>
                        编辑此配置
                      </UiButton>
                      <UiButton
                        kind="text"
                        loading={testingIds.has(activeProfile.id)}
                        disabled={busy}
                        onClick={() => void testConnection(activeProfile)}
                      >
                        测试连接
                      </UiButton>
                    </div>
                    {testMessages[activeProfile.id] ? (
                      <p className="field-hint">{testMessages[activeProfile.id]}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="field-hint">尚未选择配置，请先添加并启用。</p>
                )}
              </div>

              <div className="ai-toolbar">
                <UiInput
                  value={search}
                  onChange={setSearch}
                  placeholder="搜索名称、服务商或模型"
                  aria-label="搜索配置"
                />
                <UiSegmented
                  value={environmentFilter || 'all'}
                  aria-label="环境筛选"
                  options={[{ label: '全部环境', value: 'all' }, ...environmentOptions]}
                  onChange={(value) =>
                    setEnvironmentFilter(value === 'all' ? '' : (value as AiEnvironmentTag))
                  }
                />
              </div>

              {!profiles.length ? (
                <div className="ai-empty">
                  <UiEmpty description="还没有配置。添加 AI 服务后，可保存模型与连接信息。" />
                  {canWrite ? (
                    <UiButton kind="primary" onClick={() => openCreate()}>
                      新建配置
                    </UiButton>
                  ) : null}
                </div>
              ) : !filteredProfiles.length ? (
                <div className="ai-empty">
                  <UiEmpty description="没有匹配的配置，调整关键词或环境后再试。" />
                  <UiButton
                    kind="text"
                    onClick={() => {
                      setSearch('');
                      setEnvironmentFilter('');
                    }}
                  >
                    清除筛选
                  </UiButton>
                </div>
              ) : (
                <div className="ai-profile-grid">
                  {filteredProfiles.map((profile) => (
                    <article
                      key={profile.id}
                      className={`ai-profile-card${profile.id === activeProfileId ? ' active' : ''}`}
                    >
                      <div className="ai-profile-top">
                        <div>
                          <h3>{profile.name}</h3>
                          <p>{findAiProvider(profile.providerId).name}</p>
                        </div>
                        <div className="ai-profile-tags">
                          {profile.id === activeProfileId ? <UiTag>活动</UiTag> : null}
                          {profile.isDefault ? <UiTag>默认</UiTag> : null}
                          <UiTag>{environmentLabel(profile.environmentTag)}</UiTag>
                        </div>
                      </div>
                      <dl className="ai-profile-meta">
                        <div>
                          <dt>模型</dt>
                          <dd>{profile.model}</dd>
                        </div>
                        <div>
                          <dt>Base URL</dt>
                          <dd>{profile.baseUrl}</dd>
                        </div>
                        <div>
                          <dt>密钥</dt>
                          <dd>{profile.hasApiKey ? '已保存' : '未配置'}</dd>
                        </div>
                      </dl>
                      {profile.note ? <p className="field-hint">{profile.note}</p> : null}
                      {testMessages[profile.id] ? (
                        <p className="field-hint">{testMessages[profile.id]}</p>
                      ) : null}
                      <div className="ai-profile-actions">
                        {canWrite && profile.enabled && profile.id !== activeProfileId ? (
                          <UiButton
                            kind="primary"
                            disabled={busy}
                            onClick={() => void activate(profile)}
                          >
                            设为活动
                          </UiButton>
                        ) : null}
                        {canWrite ? (
                          <UiButton
                            kind="text"
                            loading={testingIds.has(profile.id)}
                            disabled={busy}
                            onClick={() => void testConnection(profile)}
                          >
                            测试
                          </UiButton>
                        ) : null}
                        {canWrite ? (
                          <UiButton kind="text" disabled={busy} onClick={() => openEdit(profile)}>
                            编辑
                          </UiButton>
                        ) : null}
                        {canWrite ? (
                          <UiButton
                            kind="danger"
                            disabled={busy}
                            onClick={() => setDeleting(profile)}
                          >
                            删除
                          </UiButton>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <aside className="ai-side panel">
              <h2>使用偏好</h2>
              <p className="field-hint">
                文字任务默认使用当前活动配置；在此查看生效信息与安全说明。
              </p>
              <div className="ai-pref-block">
                <strong>活动配置</strong>
                {activeProfile ? (
                  <p>
                    {activeProfile.name} · {activeProfile.model}
                  </p>
                ) : (
                  <p className="field-hint">未指定</p>
                )}
                {activeProfile && canWrite ? (
                  <UiButton kind="text" onClick={() => openEdit(activeProfile)}>
                    编辑此配置
                  </UiButton>
                ) : null}
              </div>
              <div className="ai-pref-block">
                <strong>数据与密钥</strong>
                <p className="field-hint">
                  API Key 仅保存在服务端数据库，列表接口只返回是否已配置；编辑时留空表示保留原密钥。
                </p>
              </div>
            </aside>
          </div>
        ) : (
          <section className="panel ai-providers">
            <div className="ai-section-head">
              <div>
                <h2>AI 服务商</h2>
                <p>管理服务商目录与连接支持；具体模型密钥仍保存在对应配置中。</p>
              </div>
            </div>
            <div className="ai-provider-grid">
              {AI_PROVIDER_PRESETS.map((provider) => (
                <article key={provider.providerId} className="ai-provider-card">
                  <h3>{provider.name}</h3>
                  <p>{provider.description}</p>
                  <dl className="ai-profile-meta">
                    <div>
                      <dt>默认 Base URL</dt>
                      <dd>{provider.baseUrl}</dd>
                    </div>
                    <div>
                      <dt>默认模型</dt>
                      <dd>{provider.model || '自定义'}</dd>
                    </div>
                  </dl>
                  {canWrite ? (
                    <UiButton
                      kind="primary"
                      disabled={busy}
                      onClick={() => openCreate(provider.providerId)}
                    >
                      使用此服务商
                    </UiButton>
                  ) : null}
                </article>
              ))}
            </div>
            <p className="field-hint ai-lock-note">
              API Key 保存在服务端，不会写入浏览器本地存储。
            </p>
          </section>
        )}
      </UiSpin>

      {editorOpen ? (
        <AppDialog
          title={editingId == null ? '新建 AI 配置' : '编辑 AI 配置'}
          className="menu-dialog"
          busy={busy}
          onClose={() => setEditorOpen(false)}
        >
          <form className="modal-body ai-editor" onSubmit={(event) => void saveProfile(event)}>
            <label className="field">
              <span>名称</span>
              <UiInput
                value={form.name}
                onChange={(value) => setForm((current) => ({ ...current, name: value }))}
                required
                aria-label="配置名称"
              />
            </label>
            <label className="field">
              <span>服务商</span>
              <UiSelect
                value={form.providerId}
                options={providerOptions}
                aria-label="服务商"
                onChange={changeProvider}
              />
            </label>
            <label className="field">
              <span>Base URL</span>
              <UiInput
                value={form.baseUrl}
                onChange={(value) => setForm((current) => ({ ...current, baseUrl: value }))}
                required
                aria-label="Base URL"
              />
            </label>
            <label className="field">
              <span>API Key</span>
              <UiInput
                value={form.apiKey ?? ''}
                type="password"
                onChange={(value) => setForm((current) => ({ ...current, apiKey: value }))}
                placeholder={
                  editingId != null
                    ? profiles.find((item) => item.id === editingId)?.hasApiKey
                      ? '已保存，留空表示不修改'
                      : '输入 API Key'
                    : '输入 API Key'
                }
                aria-label="API Key"
                autoComplete="new-password"
              />
            </label>
            {editingId != null ? (
              <label className="settings-row">
                <span>清除已保存密钥</span>
                <UiSwitch
                  checked={!!form.clearApiKey}
                  onChange={(value) => setForm((current) => ({ ...current, clearApiKey: value }))}
                  aria-label="清除已保存密钥"
                />
              </label>
            ) : null}
            <div className="field">
              <span>默认模型</span>
              <div className="ai-model-row">
                {modelOptions.length ? (
                  <UiSelect
                    value={form.model}
                    aria-label="默认模型"
                    options={modelOptions}
                    onChange={(value) => setForm((current) => ({ ...current, model: value }))}
                  />
                ) : (
                  <UiInput
                    value={form.model}
                    onChange={(value) => setForm((current) => ({ ...current, model: value }))}
                    required
                    aria-label="默认模型"
                    placeholder="例如 gpt-4o-mini，或先拉取模型"
                  />
                )}
                <UiButton
                  kind="default"
                  loading={probing}
                  disabled={busy || probing}
                  onClick={() => void fetchModels()}
                >
                  拉取模型
                </UiButton>
              </div>
              {probeMessage ? <p className="field-hint">{probeMessage}</p> : null}
            </div>
            <label className="field">
              <span>系统提示词</span>
              <UiTextarea
                value={form.systemPrompt}
                rows={4}
                onChange={(value) => setForm((current) => ({ ...current, systemPrompt: value }))}
                aria-label="系统提示词"
              />
            </label>
            <label className="field">
              <span>环境</span>
              <UiSegmented
                value={form.environmentTag}
                options={environmentOptions}
                aria-label="环境"
                onChange={(value) =>
                  setForm((current) => ({
                    ...current,
                    environmentTag: value as AiEnvironmentTag,
                  }))
                }
              />
            </label>
            <label className="field">
              <span>备注</span>
              <UiInput
                value={form.note}
                onChange={(value) => setForm((current) => ({ ...current, note: value }))}
                aria-label="备注"
              />
            </label>
            <div className="settings-row">
              <span>启用此配置</span>
              <UiSwitch
                checked={form.enabled}
                onChange={(value) => setForm((current) => ({ ...current, enabled: value }))}
                aria-label="启用此配置"
              />
            </div>
            <div className="settings-row">
              <span>设为默认配置</span>
              <UiSwitch
                checked={form.isDefault}
                onChange={(value) => setForm((current) => ({ ...current, isDefault: value }))}
                aria-label="设为默认配置"
              />
            </div>
            {dialogTestMessage ? (
              <p className="field-hint" role="status">
                {dialogTestMessage}
              </p>
            ) : null}
            <div className="dialog-actions">
              <UiButton
                kind="default"
                loading={dialogTesting}
                disabled={!canTestFromEditor}
                onClick={() => void testFromEditor()}
              >
                测试连接
              </UiButton>
              <UiButton
                kind="default"
                disabled={busy || dialogTesting}
                onClick={() => setEditorOpen(false)}
              >
                取消
              </UiButton>
              <UiButton
                kind="primary"
                htmlType="submit"
                loading={busy}
                disabled={busy || dialogTesting}
              >
                保存配置
              </UiButton>
            </div>
          </form>
        </AppDialog>
      ) : null}

      {deleting ? (
        <AppDialog title="删除 AI 配置" busy={busy} onClose={() => setDeleting(null)}>
          <div className="modal-body">
            <p>确定删除「{deleting.name}」及其保存的凭据吗？此操作不可恢复。</p>
            <div className="dialog-actions">
              <UiButton kind="default" disabled={busy} onClick={() => setDeleting(null)}>
                取消
              </UiButton>
              <UiButton kind="danger" loading={busy} disabled={busy} onClick={() => void confirmDelete()}>
                删除
              </UiButton>
            </div>
          </div>
        </AppDialog>
      ) : null}
    </section>
  );
}
