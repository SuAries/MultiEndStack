import { useEffect, useState } from 'react';
import { reportError } from '@/utils/feedback';
import { features } from '@/config/features';
import { loadDesktopDiagnostics, type DesktopDiagnostics } from '@/desktop/diagnostics';
import { UiAlert, UiButton } from '@/ui';

export function DesktopDiagPage() {
  const [diag, setDiag] = useState<DesktopDiagnostics | null>(null);
  const [loading, setLoading] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      setDiag(await loadDesktopDiagnostics());
    } catch (cause) {
      reportError(cause);
      setDiag(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (features.desktopDiag) void refresh();
  }, []);

  if (!features.desktopDiag) {
    return (
      <section>
        <header className="page-heading">
          <h1>桌面自检</h1>
        </header>
        <UiAlert type="warning">
          特性未启用或当前不是桌面目标。请设置 VITE_FEATURE_DESKTOP_DIAG=true、Tauri/Electron 目标，以及后端
          MULTIENDSTACK_FEATURE_DESKTOP_DIAG=true。
        </UiAlert>
      </section>
    );
  }

  return (
    <section>
      <header className="page-heading">
        <h1>桌面自检</h1>
        <p>通过原生 IPC 查看应用版本、数据目录与后端代理配置。</p>
      </header>
      <div className="toolbar">
        <UiButton disabled={loading} onClick={() => void refresh()}>
          刷新
        </UiButton>
      </div>
{loading && (
        <div className="status-line" role="status">
          正在读取诊断信息…
        </div>
      )}
      {diag && !loading && (
        <dl className="settings-panel">
          <div className="settings-row">
            <dt>应用</dt>
            <dd>
              {diag.appName} · {diag.appVersion}
            </dd>
          </div>
          <div className="settings-row">
            <dt>平台</dt>
            <dd>{diag.platform}</dd>
          </div>
          <div className="settings-row">
            <dt>桌面目标</dt>
            <dd>{diag.desktopTarget}</dd>
          </div>
          <div className="settings-row">
            <dt>后端代理</dt>
            <dd>{diag.backendUrl}</dd>
          </div>
          <div className="settings-row">
            <dt>用户数据目录</dt>
            <dd>{diag.userDataDir}</dd>
          </div>
          <div className="settings-row">
            <dt>配置目录</dt>
            <dd>{diag.configDir}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}