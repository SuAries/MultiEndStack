import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { reportError } from '@/utils/feedback';
import { features } from '@/config/features';
import { admin } from '@/store/session';
import { UiAlert, UiButton, UiTable } from '@/ui';

interface MicroAppRecord {
  id: string;
  title: string;
  entry: string;
  routePrefix: string;
  menuPath?: string;
  healthUrl: string;
}

interface MicroAppsFile {
  apps: MicroAppRecord[];
}

type ProbeState = 'idle' | 'loading' | 'ok' | 'fail';

function probeLabel(item: { state: ProbeState; detail: string } | undefined): string {
  if (!item || item.state === 'idle') return '—';
  if (item.state === 'loading') return '探针中…';
  if (item.state === 'ok') return `正常（${item.detail}）`;
  return `失败（${item.detail}）`;
}

const shell: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 16 };
const panel: CSSProperties = {
  background: '#fff',
  border: '1px solid #e5ebf2',
  borderRadius: 14,
  overflow: 'hidden',
  padding: 4,
};
const probeCard: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '14px 16px',
  background: '#fff',
  border: '1px solid #e5ebf2',
  borderRadius: 12,
};
const tag: CSSProperties = {
  fontSize: 12,
  color: '#4b6358',
  background: '#eef7f2',
  borderRadius: 999,
  padding: '4px 10px',
};
const empty: CSSProperties = {
  padding: 28,
  textAlign: 'center',
  color: '#66788a',
  background: '#f8fafc',
  border: '1px dashed #d5dee8',
  borderRadius: 12,
};

export function MicroRegistryPage() {
  const [apps, setApps] = useState<MicroAppRecord[]>([]);
  const [error, setError] = useState('');
  const [probes, setProbes] = useState<Record<string, { state: ProbeState; detail: string }>>({});
  const mountedRef = useRef(true);
  const controllersRef = useRef(new Set<AbortController>());

  async function loadRegistry() {
    setError('');
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}micro-apps.json`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`无法读取 micro-apps.json（HTTP ${response.status}）`);
      const payload = (await response.json()) as MicroAppsFile;
      if (mountedRef.current) setApps(Array.isArray(payload.apps) ? payload.apps : []);
    } catch (cause) {
      if (mountedRef.current) {
        setError(reportError(cause));
        setApps([]);
      }
    }
  }

  async function probeHealth(record: MicroAppRecord) {
    setProbes((current) => ({ ...current, [record.id]: { state: 'loading', detail: '探针中…' } }));
    const started = performance.now();
    const controller = new AbortController();
    controllersRef.current.add(controller);
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(record.healthUrl, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!mountedRef.current) return;
      const latency = Math.round(performance.now() - started);
      setProbes((current) => ({
        ...current,
        [record.id]: {
          state: response.ok ? 'ok' : 'fail',
          detail: `HTTP ${response.status} · ${latency}ms`,
        },
      }));
    } catch (cause) {
      if (!mountedRef.current) return;
      const latency = Math.round(performance.now() - started);
      const message = cause instanceof Error ? cause.message : String(cause);
      setProbes((current) => ({
        ...current,
        [record.id]: { state: 'fail', detail: `${message} · ${latency}ms` },
      }));
    } finally {
      window.clearTimeout(timeout);
      controllersRef.current.delete(controller);
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    const controllers = controllersRef.current;
    if (features.microRegistry) void loadRegistry();
    return () => {
      mountedRef.current = false;
      for (const controller of controllers) controller.abort();
      controllers.clear();
    };
  }, []);

  if (!features.microRegistry) {
    return (
      <section style={shell}>
        <header className="page-heading">
          <h1>微应用注册表</h1>
        </header>
        <UiAlert type="warning">
          特性未启用或当前不是微前端 Host。请设置 VITE_FEATURE_MICRO_REGISTRY=true、Host 目标
          VITE_MULTIENDSTACK_MICRO_ROLE=host，以及后端 MULTIENDSTACK_FEATURE_MICRO_REGISTRY=true。
        </UiAlert>
      </section>
    );
  }

  return (
    <section style={shell}>
      <header className="page-heading">
        <h1>微应用注册表</h1>
        <p>只读查看 Host 静态配置与子应用健康探针（浏览器侧，受 CORS 影响）。</p>
      </header>
      {!admin.can('menus:read') && <UiAlert type="warning">缺少 menus:read 权限。</UiAlert>}
      <div>
        <UiButton onClick={() => void loadRegistry()}>重新加载配置</UiButton>
      </div>
      <div style={panel}>
        <UiTable
          columns={[
            { key: 'id', title: 'ID' },
            { key: 'title', title: '名称' },
            { key: 'entry', title: '入口' },
            { key: 'routePrefix', title: '路由前缀' },
            { key: 'menuPath', title: '菜单绑定' },
            { key: 'healthUrl', title: '健康地址' },
          ]}
          rows={apps.map((row) => ({ ...row, menuPath: row.menuPath ?? '—' }))}
        />
      </div>
      {apps.map((row) => (
        <div style={probeCard} key={row.id}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <strong>{row.title}</strong>
            <span style={tag}>{probeLabel(probes[row.id])}</span>
          </div>
          <UiButton kind="text" onClick={() => void probeHealth(row)}>
            探针
          </UiButton>
        </div>
      ))}
      {!apps.length && !error && <div style={empty}>配置为空，请编辑 frontend/public/micro-apps.json。</div>}
    </section>
  );
}
