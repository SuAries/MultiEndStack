export interface DesktopDiagnostics {
  appName: string;
  appVersion: string;
  platform: string;
  backendUrl: string;
  userDataDir: string;
  configDir: string;
  desktopTarget: string;
}

/** Browser stub when not running inside a desktop shell. Overwritten by Tauri/Electron overlay. */
export async function loadDesktopDiagnostics(): Promise<DesktopDiagnostics> {
  return {
    appName: 'MultiEndStack',
    appVersion: 'browser',
    platform: typeof navigator !== 'undefined' ? navigator.platform : 'unknown',
    backendUrl: '(browser — 非桌面 IPC)',
    userDataDir: '—',
    configDir: '—',
    desktopTarget: 'browser',
  };
}