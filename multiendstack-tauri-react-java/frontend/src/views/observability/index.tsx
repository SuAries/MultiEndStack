import { useEffect, useState, type FormEvent } from 'react';
import {
  api,
  type Audit,
  type ObservabilityHealth,
  type SessionRow,
} from '@/api';
import { reportError } from '@/utils/feedback';
import { admin } from '@/store/session';
import { features } from '@/config/features';
import { UiAlert, UiButton, UiInput } from '@/ui';

type Tab = 'audit' | 'sessions' | 'health';

export function ObservabilityPage() {
  const [tab, setTab] = useState<Tab>('audit');
  const [loading, setLoading] = useState(false);
  const [audits, setAudits] = useState<Audit[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [health, setHealth] = useState<ObservabilityHealth | null>(null);
  const size = 20;

  async function loadAudit(nextPage = page) {
    if (!admin.can('audit:read')) return;
    setLoading(true);
    try {
      const result = await api.auditSearch({
        actor: actor.trim() || undefined,
        action: action.trim() || undefined,
        from: from || undefined,
        to: to || undefined,
        page: nextPage,
        size,
      });
      setAudits(result.items);
      setTotal(result.total);
      setPage(nextPage);
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  async function loadSessions() {
    if (!admin.can('sessions:read')) return;
    setLoading(true);
    try {
      setSessions((await api.sessions()).items);
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  async function loadHealth() {
    if (!admin.can('audit:read')) return;
    setLoading(true);
    try {
      setHealth(await api.observabilityHealth());
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  async function switchTab(next: Tab) {
    setTab(next);
    if (next === 'audit') await loadAudit(1);
    if (next === 'sessions') await loadSessions();
    if (next === 'health') await loadHealth();
  }

  async function onSearch(event: FormEvent) {
    event.preventDefault();
    await loadAudit(1);
  }

  async function revoke(id: string) {
    if (!admin.can('sessions:write')) return;
    try {
      await api.revokeSession(id);
      await loadSessions();
    } catch (cause) {
      reportError(cause);
    }
  }

  useEffect(() => {
    if (features.observability) void loadAudit(1);
  }, []);

  if (!features.observability) {
    return (
      <section>
        <header className="page-heading">
          <h1>可观测中心</h1>
        </header>
        <UiAlert type="warning">
          特性开关未开启。请设置 VITE_FEATURE_OBSERVABILITY=true 与后端 MULTIENDSTACK_FEATURE_OBSERVABILITY=true。
        </UiAlert>
      </section>
    );
  }

  return (
    <section>
      <header className="page-heading">
        <h1>可观测中心</h1>
        <p>审计检索、在线会话与后端健康探针。</p>
      </header>
      <div className="toolbar" role="tablist">
        <UiButton kind={tab === 'audit' ? 'primary' : 'text'} onClick={() => void switchTab('audit')}>
          审计
        </UiButton>
        <UiButton kind={tab === 'sessions' ? 'primary' : 'text'} onClick={() => void switchTab('sessions')}>
          会话
        </UiButton>
        <UiButton kind={tab === 'health' ? 'primary' : 'text'} onClick={() => void switchTab('health')}>
          健康
        </UiButton>
      </div>
{loading && (
        <div className="status-line" role="status">
          正在加载…
        </div>
      )}

      {tab === 'audit' && (
        <section className="panel">
          <form className="toolbar" onSubmit={(event) => void onSearch(event)}>
            <UiInput value={actor} onChange={setActor} placeholder="操作人" aria-label="操作人" />
            <UiInput value={action} onChange={setAction} placeholder="动作" aria-label="动作" />
            <UiInput value={from} onChange={setFrom} placeholder="开始时间 ISO" aria-label="开始时间" />
            <UiInput value={to} onChange={setTo} placeholder="结束时间 ISO" aria-label="结束时间" />
            <UiButton htmlType="submit">查询</UiButton>
          </form>
          <div className="audit-list">
            {audits.map((item, index) => (
              <div className="audit-row" key={`${item.createdAt}-${index}`}>
                <strong>{item.actor}</strong>
                <span>{item.action}</span>
                <span className="tag">{item.target}</span>
                <time>{item.createdAt}</time>
              </div>
            ))}
            {!audits.length && <div className="empty">暂无操作记录</div>}
          </div>
          <div className="toolbar">
            <span>共 {total} 条</span>
            <UiButton disabled={page <= 1} onClick={() => void loadAudit(page - 1)}>
              上一页
            </UiButton>
            <UiButton disabled={page * size >= total} onClick={() => void loadAudit(page + 1)}>
              下一页
            </UiButton>
          </div>
        </section>
      )}

      {tab === 'sessions' && (
        <section className="panel">
          {!admin.can('sessions:read') && <UiAlert type="warning">缺少 sessions:read 权限</UiAlert>}
          {sessions.map((item) => (
            <div className="audit-row" key={item.id}>
              <strong>{item.displayName || item.username}</strong>
              <span>{item.username}</span>
              <span className="tag">{item.id.slice(0, 8)}…</span>
              <time>{item.expiresAt}</time>
              {item.current && <span className="tag">当前</span>}
              {admin.can('sessions:write') && !item.current && (
                <UiButton kind="text" onClick={() => void revoke(item.id)}>
                  强制下线
                </UiButton>
              )}
            </div>
          ))}
          {!sessions.length && <div className="empty">暂无在线会话</div>}
        </section>
      )}

      {tab === 'health' && health && (
        <section className="panel settings-panel">
          <div className="settings-row">
            <div>状态</div>
            <div>{health.status}</div>
          </div>
          <div className="settings-row">
            <div>数据库</div>
            <div>
              {health.database.ok ? '正常' : '异常'}（{health.database.mode}）
            </div>
          </div>
          <div className="settings-row">
            <div>会话存储</div>
            <div>
              {health.sessionStore.mode} / listable={String(health.sessionStore.listable)}
            </div>
          </div>
          <div className="settings-row">
            <div>限流键</div>
            <div>
              {health.rateLimit.activeKeys} / {health.rateLimit.maxKeys}
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
