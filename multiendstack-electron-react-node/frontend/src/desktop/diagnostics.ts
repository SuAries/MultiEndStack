import type { DesktopDiagnostics } from './transport';

export type { DesktopDiagnostics };

export async function loadDesktopDiagnostics(): Promise<DesktopDiagnostics> {
  if (!window.multiendstackDesktop?.diagnostics) {
    throw new Error('桌面 IPC 不可用，请使用 desktop:dev 或 desktop:start 启动');
  }
  return window.multiendstackDesktop.diagnostics();
}
