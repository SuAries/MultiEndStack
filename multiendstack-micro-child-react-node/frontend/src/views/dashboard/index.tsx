import { api } from '@/api';
import { admin } from '@/store/session';
import { useAdmin, useResource } from '@/store/app';
import { auditActionLabel, auditTargetLabel } from '@/utils/audit-labels';
import { UiButton } from '@/ui';
import { AppIcon } from '@/components/AppIcon';
export function DashboardPage() {
  const state = useAdmin();
  const resource = useResource(async () => ({
    stats: await api.dashboard(),
    audit: admin.can('audit:read') ? await api.audit() : [],
  }));
  const { data, loading, error } = resource;
  const stats = data
    ? [
        { label: '用户账号', value: data.stats.users, icon: 'users' },
        { label: '启用用户', value: data.stats.enabledUsers, icon: 'shield' },
        { label: '系统角色', value: data.stats.roles, icon: 'layers' },
        { label: '页面入口', value: data.stats.menus, icon: 'monitor' },
      ]
    : [];
  return (
    <section>
      <header className="page-heading">
        <h1>工作台</h1>
        <p>工作空间概览与最近的系统操作。</p>
      </header>
      <div className="dashboard-welcome">
        <div>
          <h2>你好，{state.user?.displayName}</h2>
          <p>所有页面和数据，始于清晰可靠的连接。</p>
        </div>
        <img
          className="brand-art"
          src="/assets/dashboard-illustration.webp"
          alt="MultiEndStack 原创插画"
          width={260}
          height={195}
          decoding="async"
        />
      </div>
      {error && (
        <div className="status-line" role="status">
          加载失败 <UiButton onClick={() => void resource.reload()}>重试</UiButton>
        </div>
      )}
      {loading && (
        <div className="status-line" role="status">
          正在读取工作空间数据…
        </div>
      )}
      <div className="dashboard-stats">
        {stats.map((item) => (
          <article className="stat" key={item.label}>
            <AppIcon name={item.icon} />
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </article>
        ))}
      </div>
      {admin.can('audit:read') && (
        <section className="panel">
          <div className="toolbar">
            <h2>最近操作</h2>
            <UiButton
              aria-label="刷新工作台"
              disabled={loading}
              onClick={() => void resource.reload()}
            >
              <AppIcon name="refresh" />
            </UiButton>
          </div>
          <div className="audit-list">
            {data?.audit.map((item, index) => (
              <div className="audit-row" key={index}>
                <strong>{item.actor}</strong>
                <span>{auditActionLabel(item.action)}</span>
                <span className="tag" title={item.target}>
                  {auditTargetLabel(item.target)}
                </span>
                <time>{new Date(item.createdAt).toLocaleString('zh-CN', { hour12: false })}</time>
              </div>
            ))}
            {data && !data.audit.length && <div className="empty">暂无操作记录</div>}
          </div>
        </section>
      )}
    </section>
  );
}
