import { useEffect, useState } from 'react';
import { api, type WebhookView } from '@/api';
import { reportError } from '@/utils/feedback';
import { admin } from '@/store/session';
import { features } from '@/config/features';
import { UiAlert, UiButton, UiTable } from '@/ui';

export function WebhooksPage() {
  const [items, setItems] = useState<WebhookView[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function load() {
    if (!features.webhooks) return;
    setLoading(true);
    setError('');
    try {
      setItems((await api.webhooks()).items);
    } catch (cause) {
      setError(reportError(cause));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (features.webhooks) void load();
  }, []);

  if (!features.webhooks) {
    return (
      <section>
        <UiAlert type="warning">
          请设置 VITE_FEATURE_WEBHOOKS=true 与后端 MULTIENDSTACK_FEATURE_WEBHOOKS=true。
        </UiAlert>
      </section>
    );
  }

  return (
    <section>
      <header className="page-heading">
        <h1>Webhook</h1>
        <p>出站事件钩子目录（演示数据；生产接入需自行鉴权与重试策略）。</p>
      </header>
      {!admin.can('audit:read') && <UiAlert type="warning">缺少 audit:read 权限。</UiAlert>}
<div className="toolbar">
        <UiButton disabled={loading} onClick={() => void load()}>
          刷新
        </UiButton>
      </div>
      <UiTable
        columns={[
          { key: 'id', title: 'ID' },
          { key: 'name', title: '名称' },
          { key: 'version', title: '版本' },
          { key: 'enabled', title: '启用' },
        ]}
        rows={items.map((row) => ({ ...row, enabled: row.enabled ? '是' : '否' }))}
      />
      {!items.length && !loading && !error && <div className="empty">暂无 Webhook 配置。</div>}
    </section>
  );
}