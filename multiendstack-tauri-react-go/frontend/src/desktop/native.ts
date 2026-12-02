import { invoke } from '@tauri-apps/api/core';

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

interface DraftListWire {
  items: Array<{
    id: string;
    entity: string;
    payloadJson: string;
    updatedAt: string;
    syncStatus: string;
  }>;
}

export async function packDesktopLogs(): Promise<LogPackResult> {
  return invoke<LogPackResult>('desktop_log_pack');
}

export async function listLocalDrafts(): Promise<LocalDraft[]> {
  const payload = await invoke<DraftListWire>('desktop_drafts_list');
  return payload.items;
}

export async function saveLocalDraft(input: {
  id?: string;
  entity: string;
  payloadJson: string;
  syncStatus?: string;
}): Promise<LocalDraft> {
  return invoke<LocalDraft>('desktop_drafts_save', { input });
}

export async function deleteLocalDraft(id: string): Promise<void> {
  await invoke('desktop_drafts_delete', { input: { id } });
}