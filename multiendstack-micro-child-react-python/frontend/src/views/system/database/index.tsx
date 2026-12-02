import { useEffect, useRef, useState } from 'react';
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
  type DatabaseConnectionInput,
  type DatabaseSettingsView,
} from '@/api/database';
import { admin } from '@/store/session';
import { UiButton, UiInput, UiSelect } from '@/ui';

export function DatabaseSettingsPage() {
  const controller = useRef<AbortController>(null);
  const [reload, setReload] = useState(0);
  const [settings, setSettings] = useState<DatabaseSettingsView>();
  const [form, setForm] = useState(() => databaseDraft('postgresql'));
  const [busy, setBusy] = useState<'load' | 'test' | 'activate'>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const savedPassword = hasSavedDatabasePassword(form, settings);

  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    setBusy('load');
    setError('');
    void getDatabaseSettings(request.signal).then((view) => {
      if (request.signal.aborted) return;
      setSettings(view);
      setForm(databaseDraft(isDatabaseEngine(view.activeEngine) ? view.activeEngine : 'postgresql', view));
    }).catch((cause) => {
      if (!request.signal.aborted) setError(errorMessage(cause));
    }).finally(() => {
      if (!request.signal.aborted) setBusy(undefined);
    });
    return () => request.abort();
  }, [reload]);

  function change(partial: Partial<DatabaseConnectionInput>) {
    setForm((current) => ({ ...current, ...partial }));
    setError('');
    setNotice('');
  }

  async function submit(action: 'test' | 'activate') {
    const signal = controller.current?.signal;
    if (busy || !settings || !signal) return;
    if (!form.host.trim() || !form.database.trim() || !form.username.trim() ||
      !Number.isInteger(form.port) || form.port < 1 || form.port > 65535) {
      setError('请填写主机、数据库和用户名，端口须在 1 至 65535 之间');
      setNotice('');
      return;
    }
    setBusy(action);
    setError('');
    setNotice('');
    try {
      const input = { ...form, database: form.database.trim() };
      if (action === 'test') {
        const { latencyMs } = await testDatabase(input, signal);
        if (!signal.aborted) setNotice('连接成功（' + latencyMs + ' ms）');
        return;
      }
      const { id } = await activateDatabase(input, signal);
      if (signal.aborted) return;
      setForm((current) => ({ ...current, password: '' }));
      setNotice('正在检查迁移并切换数据库，请稍候…');
      const result = await waitForDatabaseSwitch(id, signal);
      if (result.status === 'failed') throw new Error(result.message);
      setNotice(result.message);
      admin.clear();
    } catch (cause) {
      if (!signal.aborted) {
        setError(errorMessage(cause));
        setNotice('');
      }
    } finally {
      if (!signal.aborted) setBusy(undefined);
    }
  }

  return (
    <section className="database-settings">
      <header className="page-heading">
        <h1>数据库配置</h1>
        <p>配置后端使用的 PostgreSQL 或 MySQL 连接。</p>
      </header>
      {busy === 'load' && <p className="status-line" role="status">正在加载数据库配置…</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {!settings && busy !== 'load' && <UiButton onClick={() => setReload((value) => value + 1)}>重新加载</UiButton>}
      {settings && (
        <>
          <section className="panel database-settings-panel">
            <h2>当前连接</h2>
            <p><strong>{databaseEngineName(settings.activeEngine)}</strong></p>
            {settings.activeConnection && (
              <p className="field-hint database-settings-address">
                {settings.activeConnection.host}:{settings.activeConnection.port} / {settings.activeConnection.database}
              </p>
            )}
          </section>
          <form className="panel database-settings-panel" onSubmit={(event) => {
            event.preventDefault();
            void submit('activate');
          }}>
            <h2>连接配置</h2>
            <div className="form-grid">
              <label className="field">
                <span>数据库类型</span>
                <UiSelect value={form.engine} options={databaseEngines} disabled={!!busy} aria-label="数据库类型"
                  onChange={(value) => { if (isDatabaseEngine(value)) change(databaseDraft(value, settings)); }} />
              </label>
              <label className="field">
                <span>TLS</span>
                <UiSelect value={form.tlsMode} options={databaseTlsModes} disabled={!!busy} aria-label="TLS"
                  onChange={(value) => { if (isDatabaseTlsMode(value)) change({ tlsMode: value }); }} />
              </label>
              <label className="field">
                <span>主机</span>
                <UiInput value={form.host} onChange={(host) => change({ host })} required disabled={!!busy} aria-label="主机" />
              </label>
              <label className="field">
                <span>端口</span>
                <UiInput type="number" min={1} max={65535} step={1} value={String(form.port || '')} onChange={(value) => change({ port: Number(value) })}
                  required disabled={!!busy} aria-label="端口" />
              </label>
              <label className="field">
                <span>数据库名</span>
                <UiInput value={form.database} onChange={(database) => change({ database })} required disabled={!!busy} aria-label="数据库名" />
              </label>
              <label className="field">
                <span>用户名</span>
                <UiInput value={form.username} onChange={(username) => change({ username })} required disabled={!!busy} aria-label="用户名" />
              </label>
              <label className="field wide">
                <span>密码</span>
                <UiInput type="password" value={form.password} onChange={(password) => change({ password })}
                  disabled={!!busy} autoComplete="new-password" aria-label="密码"
                  placeholder={savedPassword ? '已保存密码，留空沿用' : '请输入数据库密码'} />
              </label>
            </div>
            <p className="field-hint">切换会初始化目标库的 MultiEndStack 表并重启后端，完成后需要重新登录。两边的数据分别保存在各自的库里。</p>
            <div className="database-settings-actions">
              <UiButton disabled={!!busy} loading={busy === 'test'} onClick={() => void submit('test')}>测试连接</UiButton>
              <UiButton kind="primary" htmlType="submit" disabled={!!busy} loading={busy === 'activate'}>保存并切换</UiButton>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
