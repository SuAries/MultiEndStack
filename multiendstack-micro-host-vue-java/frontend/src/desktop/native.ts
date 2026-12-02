/** Browser stub when not running inside a desktop shell. Overwritten by Tauri/Electron overlay. */

export interface LogPackResult {
  path: string;
  bytes: number;
}

export interface LocalDraft {
  id: string;
  entity: string;
  payloadJson: string;
  updatedAt: string;
  syncStatus: string;
}

export async function packDesktopLogs(_destinationPath?: string): Promise<LogPackResult> {
  throw new Error('桌面日志打包仅在 Electron/Tauri 目标可用');
}

export async function listLocalDrafts(): Promise<LocalDraft[]> {
  return [];
}

export async function saveLocalDraft(input: {
  id?: string;
  entity: string;
  payloadJson: string;
  syncStatus?: string;
}): Promise<LocalDraft> {
  throw new Error(`本地草稿仅在桌面目标可用（${input.entity}）`);
}

export async function deleteLocalDraft(_id: string): Promise<void> {
  throw new Error('本地草稿仅在桌面目标可用');
}
