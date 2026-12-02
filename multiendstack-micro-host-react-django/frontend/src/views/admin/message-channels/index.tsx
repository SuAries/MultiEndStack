import { useEffect, useState } from 'react';
import { api, type MessageChannelView } from '@/api';
import { reportError } from '@/utils/feedback';
import { admin } from '@/store/session';
import { features } from '@/config/features';
import { UiAlert, UiButton, UiTable } from '@/ui';

export function MessageChannelsPage() {
  const [items, setItems] = useState<MessageChannelView[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function load() {
    if (!features.messageChannel) return;
    setLoading(true);
    setError('');
    try {
      setItems((await api.messageChannels()).items);
    } catch (cause) {
      setError(reportError(cause));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (features.messageChannel) void load();
  }, []);

  if (!features.messageChannel) {
    return (
      <section>
        <UiAlert type="warning">
          请设置 VITE_FEATURE_MESSAGE_CHANNEL=true 与后端 MULTIENDSTACK_FEATURE_MESSAGE_CHANNEL=true。
        </UiAlert>
      </section>
    );
  }

  return (
    <section>
      <header className="page-heading">
        <h1>消息通道</h1>
        <p>契约优先的消息通道注册表（演示数据，仅特性开关开启后可见）。</p>
      </header>
      {!admin.can('menus:read') && <UiAlert type="warning">缺少 menus:read 权限。</UiAlert>}
<div className="toolbar">
        <UiButton disabled={loading} onClick={() => void load()}>
          刷新
        </UiButton>
      </div>
      <UiTable
        columns={[
          { key: 'id', title: 'ID' },
          { key: 'name', title: '名称' },
          { key: 'provider', title: '提供方' },
          { key: 'enabled', title: '启用' },
        ]}
        rows={items.map((row) => ({ ...row, enabled: row.enabled ? '是' : '否' }))}
      />
      {!items.length && !loading && !error && <div className="empty">暂无消息通道。</div>}
    </section>
  );
}
