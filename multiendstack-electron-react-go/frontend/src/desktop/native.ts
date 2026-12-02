import type { LocalDraft, LogPackResult } from './transport';

export type { LocalDraft, LogPackResult };

export async function packDesktopLogs(destinationPath?: string): Promise<LogPackResult> {
  if (!window.multiendstackDesktop?.logPack) {
    throw new Error('桌面日志打包 IPC 不可用');
  }
  return window.multiendstackDesktop.logPack(destinationPath ? { destinationPath } : {});
}

export async function listLocalDrafts(): Promise<LocalDraft[]> {
  if (!window.multiendstackDesktop?.draftsList) throw new Error('本地草稿 IPC 不可用');
  return (await window.multiendstackDesktop.draftsList()).items;
}

export async function saveLocalDraft(input: {
  id?: string;
  entity: string;
  payloadJson: string;
  syncStatus?: string;
}): Promise<LocalDraft> {
  if (!window.multiendstackDesktop?.draftsSave) throw new Error('本地草稿 IPC 不可用');
  return window.multiendstackDesktop.draftsSave(input);
}

export async function deleteLocalDraft(id: string): Promise<void> {
  if (!window.multiendstackDesktop?.draftsDelete) throw new Error('本地草稿 IPC 不可用');
  await window.multiendstackDesktop.draftsDelete({ id });
}
