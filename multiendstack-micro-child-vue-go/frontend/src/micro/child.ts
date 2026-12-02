interface HostContext { type?: unknown; theme?: unknown; permissions?: unknown; revision?: unknown }
interface MicroBridge {
  addDataListener(listener: (data: HostContext) => void, autoTrigger?: boolean): void;
  removeDataListener(listener: (data: HostContext) => void): void;
  dispatch(data: Record<string, unknown>): void;
}
declare global {
  interface Window { __MICRO_APP_ENVIRONMENT__?: boolean; __MICRO_APP_PUBLIC_PATH__?: string; microApp?: MicroBridge; unmount?: () => void; }
}

export const microHttp = {
  credentials: 'include' as const,
  ...(window.__MICRO_APP_ENVIRONMENT__ && window.__MICRO_APP_PUBLIC_PATH__ ? { baseUrl: new URL(window.__MICRO_APP_PUBLIC_PATH__).origin } : {}),
};

export function connectMicroChild(unmount: () => void) {
  const bridge = window.microApp;
  if (!window.__MICRO_APP_ENVIRONMENT__ || !bridge) return () => {};
  document.documentElement.classList.add('multiendstack-micro-child');
  ensureMicroChildStyles();
  const listener = (data: HostContext) => {
    if (data.type !== 'multiendstack:context') return;
    if (data.theme === 'dark' || data.theme === 'light') {
      document.documentElement.dataset.hostTheme = data.theme;
      document.documentElement.dataset.theme = data.theme;
    }
    // Never replace the authenticated user's permissions with host-provided data.
    bridge.dispatch({ type: 'multiendstack:ready', path: location.pathname + location.search, revision: data.revision });
  };
  bridge.addDataListener(listener, true);
  bridge.dispatch({ type: 'multiendstack:ready', path: location.pathname + location.search });
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    bridge.removeDataListener(listener);
    window.removeEventListener('unmount', cleanup);
    delete document.documentElement.dataset.hostTheme;
    document.documentElement.classList.remove('multiendstack-micro-child');
    unmount();
  };
  window.unmount = cleanup;
  window.addEventListener('unmount', cleanup, { once: true });
  return cleanup;
}

function ensureMicroChildStyles() {
  if (document.getElementById('multiendstack-micro-child-style')) return;
  const style = document.createElement('style');
  style.id = 'multiendstack-micro-child-style';
  style.textContent = `
.multiendstack-micro-child body { background: #f5f7fa; }
.multiendstack-micro-child #app { min-height: 100vh; }
.multiendstack-micro-child .admin-layout,
.multiendstack-micro-child .layout-shell { border-radius: 0; box-shadow: none; }
.multiendstack-micro-child .page-heading h1 { font-size: 22px; letter-spacing: -0.2px; }
.multiendstack-micro-child .page-heading p { color: #66788a; }
`;
  document.head.append(style);
}
