import { createVault } from '@/lib/kit';
import {
  DEFAULT_AI_CHAT_STYLE,
  isAiChatStyleId,
  type AiChatStyleId,
} from '../api/ai-chat-styles';

/** Persisted chat turns (no in-flight pending bubbles). */
export interface AiChatMemoryMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

export type AiChatOutputMode = 'normal' | 'stream';

export interface AiChatMemory {
  messages: AiChatMemoryMessage[];
  selectedProfileId: number | null;
  draft: string;
  nextId: number;
  chatStyle: AiChatStyleId;
  outputMode: AiChatOutputMode;
}

export function isAiChatOutputMode(value: unknown): value is AiChatOutputMode {
  return value === 'normal' || value === 'stream';
}

const MAX_MESSAGES = 80;
const MAX_CONTENT = 8000;
const vault = createVault({
  getItem: (key) => globalThis.window?.localStorage.getItem(key) ?? null,
  setItem: (key, value) => globalThis.window?.localStorage.setItem(key, value),
  removeItem: (key) => globalThis.window?.localStorage.removeItem(key),
}, 'multiendstack:ai-chat:');

let activeUserId: string | null = null;
let cache: AiChatMemory = emptyMemory();

function emptyMemory(): AiChatMemory {
  return {
    messages: [],
    selectedProfileId: null,
    draft: '',
    nextId: 1,
    chatStyle: DEFAULT_AI_CHAT_STYLE,
    outputMode: 'normal',
  };
}

function cloneMemory(value: AiChatMemory): AiChatMemory {
  return {
    messages: value.messages.map((item) => ({ ...item })),
    selectedProfileId: value.selectedProfileId,
    draft: value.draft,
    nextId: value.nextId,
    chatStyle: value.chatStyle,
    outputMode: value.outputMode,
  };
}

function sanitize(raw: Partial<AiChatMemory> | null | undefined): AiChatMemory {
  const base = emptyMemory();
  if (!raw || typeof raw !== 'object') return base;
  const messages: AiChatMemoryMessage[] = [];
  let pendingUser: AiChatMemoryMessage | null = null;
  if (Array.isArray(raw.messages)) {
    for (const item of raw.messages) {
      if (!item || typeof item !== 'object') continue;
      const role = item.role === 'user' || item.role === 'assistant' ? item.role : null;
      const content = typeof item.content === 'string' ? item.content.trim() : '';
      const id = typeof item.id === 'number' && Number.isSafeInteger(item.id) ? item.id : 0;
      if (!role || !content || id < 1) continue;
      const message: AiChatMemoryMessage = {
        id,
        role,
        content: content.length > MAX_CONTENT ? content.slice(0, MAX_CONTENT) : content,
      };
      if (role === 'user') {
        pendingUser = message;
      } else if (pendingUser) {
        messages.push(pendingUser, message);
        pendingUser = null;
      }
    }
  }
  const trimmed = messages.slice(-MAX_MESSAGES);
  const maxId = trimmed.reduce((max, item) => Math.max(max, item.id), 0);
  const nextId =
    typeof raw.nextId === 'number' && Number.isSafeInteger(raw.nextId) && raw.nextId > maxId
      ? raw.nextId
      : maxId + 1;
  const selectedProfileId =
    typeof raw.selectedProfileId === 'number' && Number.isSafeInteger(raw.selectedProfileId)
      ? raw.selectedProfileId
      : null;
  const draft = typeof raw.draft === 'string' && raw.draft
    ? raw.draft.slice(0, MAX_CONTENT)
    : pendingUser?.content ?? '';
  const chatStyle = isAiChatStyleId(raw.chatStyle) ? raw.chatStyle : DEFAULT_AI_CHAT_STYLE;
  const outputMode = isAiChatOutputMode(raw.outputMode) ? raw.outputMode : 'stream';
  return { messages: trimmed, selectedProfileId, draft, nextId, chatStyle, outputMode };
}

function persist(): void {
  if (!activeUserId) return;
  try {
    vault.write(activeUserId, {
      messages: cache.messages,
      selectedProfileId: cache.selectedProfileId,
      draft: cache.draft,
      nextId: cache.nextId,
      chatStyle: cache.chatStyle,
      outputMode: cache.outputMode,
    });
  } catch {
    /* Private browsing / quota — in-memory cache still covers page switches. */
  }
}

/** Load memory for the signed-in user (page remount / refresh safe). */
export function loadAiChatMemory(userId: string): AiChatMemory {
  if (!userId) return emptyMemory();
  if (activeUserId === userId) return cloneMemory(cache);
  activeUserId = userId;
  cache = sanitize(vault.read<Partial<AiChatMemory> | null>(userId, null));
  return cloneMemory(cache);
}

/** Replace persisted session state after send / clear / profile / style change. */
export function saveAiChatMemory(
  userId: string,
  input: {
    messages: Array<{ id: number; role: 'user' | 'assistant'; content: string; pending?: boolean }>;
    selectedProfileId: number | null;
    draft: string;
    nextId: number;
    chatStyle: AiChatStyleId;
    outputMode: AiChatOutputMode;
  },
): void {
  if (!userId) return;
  if (activeUserId !== userId) {
    activeUserId = userId;
  }
  cache = sanitize({
    messages: input.messages
      .filter((item) => !item.pending)
      .map((item) => ({ id: item.id, role: item.role, content: item.content })),
    selectedProfileId: input.selectedProfileId,
    draft: input.draft,
    nextId: input.nextId,
    chatStyle: input.chatStyle,
    outputMode: input.outputMode,
  });
  persist();
}

/** Drop one user's memory, or all when logging out. */
export function clearAiChatMemory(userId?: string | null): void {
  if (userId) {
    try {
      vault.remove(userId);
    } catch {
      /* ignore */
    }
    if (activeUserId === userId) {
      activeUserId = null;
      cache = emptyMemory();
    }
    return;
  }
  if (activeUserId) {
    try {
      vault.remove(activeUserId);
    } catch {
      /* ignore */
    }
  }
  activeUserId = null;
  cache = emptyMemory();
}
