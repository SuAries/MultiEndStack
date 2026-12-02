import { invoke } from '@tauri-apps/api/core';

export interface DesktopDiagnostics {
  appName: string;
  appVersion: string;
  platform: string;
  backendUrl: string;
  userDataDir: string;
  configDir: string;
  desktopTarget: string;
}

export async function loadDesktopDiagnostics(): Promise<DesktopDiagnostics> {
  return invoke<DesktopDiagnostics>('desktop_diagnostics');
}