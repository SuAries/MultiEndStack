import type { AiEnvironmentTag } from '../ai-providers';

export interface AiProfile {
  id: number;
  name: string;
  providerId: string;
  baseUrl: string;
  model: string;
  systemPrompt: string;
  environmentTag: AiEnvironmentTag;
  enabled: boolean;
  isDefault: boolean;
  hasApiKey: boolean;
  note: string;
  updatedAt: string;
}

export interface AiProfileInput {
  name: string;
  providerId: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
  systemPrompt: string;
  environmentTag: AiEnvironmentTag;
  enabled: boolean;
  isDefault: boolean;
  note: string;
  clearApiKey?: boolean;
}

export interface AiProfilesView {
  profiles: AiProfile[];
  activeProfileId: number | null;
}

export interface AiActiveInput {
  activeProfileId: number | null;
}

export interface AiProfileTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
}

export interface AiProbeModelsInput {
  baseUrl: string;
  apiKey?: string;
  profileId?: number | null;
}

export interface AiProbeModelsView {
  items: string[];
  message: string;
}

export interface AiChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatInput {
  message: string;
  profileId?: number | null;
  history?: AiChatTurn[];
}

export interface AiChatResult {
  reply: string;
  latencyMs: number;
  model: string;
  profileId: number;
}

/** Frontend must outlive upstream LLM calls (backends use ~180s). */
export const AI_CHAT_TIMEOUT_MS = 200_000;
/** Abort stream if the upstream never yields the first byte in time. */
export const AI_CHAT_STREAM_FIRST_BYTE_MS = 45_000;
export const AI_PROBE_TIMEOUT_MS = 30_000;
/** Keep recent turns only — long histories slow models and hit validation caps. */
export const AI_CHAT_HISTORY_LIMIT = 20;

export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export function emptyAiProfileInput(providerId = 'openai'): AiProfileInput {
  return {
    name: '',
    providerId,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    systemPrompt: '你是有帮助的中文助手。',
    environmentTag: 'personal',
    enabled: true,
    isDefault: false,
    note: '',
    clearApiKey: false,
  };
}

import {
  getCsrfToken, HttpError, http, isCsrfRejection, notifyUnauthorized, resolveBaseURL,
} from '../../utils/http';
import { runtimeHttpOptions } from '../runtime/http-options';

export function aiProfiles() { return http.get<AiProfilesView>('/api/me/ai-profiles'); }
export function createAiProfile(input: AiProfileInput) { return http.post<AiProfile>('/api/me/ai-profiles', input); }
export function saveAiProfile(id: number, input: AiProfileInput) { return http.put<AiProfile>(`/api/me/ai-profiles/${id}`, input); }
export function deleteAiProfile(id: number) { return http.delete<void>(`/api/me/ai-profiles/${id}`); }
export function setActiveAiProfile(input: AiActiveInput) { return http.put<AiProfilesView>('/api/me/ai-profiles/active', input); }
export function testAiProfile(id: number) {
  return http.post<AiProfileTestResult>(`/api/me/ai-profiles/${id}/test`, undefined, {
    timeout: AI_PROBE_TIMEOUT_MS,
  });
}
/** Test Base URL + API Key from the editor form (may reuse a saved key via profileId). */
export function testAiConnection(input: AiProbeModelsInput) {
  return http.post<AiProfileTestResult>('/api/me/ai-profiles/test-connection', input, {
    timeout: AI_PROBE_TIMEOUT_MS,
  });
}
export function probeAiModels(input: AiProbeModelsInput) {
  return http.post<AiProbeModelsView>('/api/me/ai-profiles/probe-models', input, {
    timeout: AI_PROBE_TIMEOUT_MS,
  });
}

function prepareChatBody(input: AiChatInput): AiChatInput {
  const history = Array.isArray(input.history)
    ? input.history.slice(-AI_CHAT_HISTORY_LIMIT)
    : input.history;
  return { ...input, history };
}

export function aiChat(input: AiChatInput, signal?: AbortSignal) {
  return http.post<AiChatResult>('/api/me/ai-chat', prepareChatBody(input), {
    timeout: AI_CHAT_TIMEOUT_MS,
    signal,
  });
}

export interface AiChatStreamHandlers {
  onDelta: (text: string) => void;
  onFallback?: () => void;
  signal?: AbortSignal;
}

interface AiChatStreamEvent {
  type?: string;
  text?: string;
  reply?: string;
  latencyMs?: number;
  model?: string;
  profileId?: number;
  message?: string;
}

/** Retry once in normal mode if the stream fails before supplying visible text. */
export async function aiChatStream(
  input: AiChatInput,
  handlers: AiChatStreamHandlers,
): Promise<AiChatResult> {
  let receivedText = false;
  try {
    return await readAiChatStream(input, {
      ...handlers,
      onDelta(text) {
        receivedText ||= !!text.trim();
        handlers.onDelta(text);
      },
    });
  } catch (error) {
    if (handlers.signal?.aborted || receivedText || !(error instanceof HttpError)) {
      throw error;
    }
    const message = (error.details as { message?: unknown } | undefined)?.message;
    if (error.status >= 400 && error.status < 500 &&
      !(typeof message === 'string' && isCsrfRejection(error.status, message))) {
      throw error;
    }
    handlers.onFallback?.();
    return aiChat(input, handlers.signal);
  }
}

async function readAiChatStream(
  input: AiChatInput,
  handlers: AiChatStreamHandlers,
): Promise<AiChatResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_CHAT_TIMEOUT_MS);
  const firstByteTimer = setTimeout(() => controller.abort(), AI_CHAT_STREAM_FIRST_BYTE_MS);
  const onAbort = () => controller.abort();
  handlers.signal?.addEventListener('abort', onAbort, { once: true });
  if (handlers.signal?.aborted) controller.abort();
  try {
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
    };
    const csrf = getCsrfToken();
    if (csrf) headers['X-CSRF-TOKEN'] = csrf;
    const transport = runtimeHttpOptions.fetch ?? fetch;
    const response = await transport(`${resolveBaseURL()}/api/me/ai-chat/stream`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(prepareChatBody(input)),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401) notifyUnauthorized();
      let details: unknown;
      try {
        details = await response.json();
      } catch {
        details = undefined;
      }
      throw new HttpError(
        `HTTP request failed (${response.status})`,
        response.status,
        'HTTP',
        details,
      );
    }
    if (!response.body) {
      throw new HttpError('模型未返回流式内容', 0, 'PARSE');
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let reply = '';
    let latencyMs = 0;
    let model = '';
    let profileId = 0;
    let sawDone = false;
    let sawByte = false;

    const consumeEvent = (raw: string) => {
      const dataLines = raw
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart());
      if (!dataLines.length) return;
      const payload = dataLines.join('\n');
      if (!payload || payload === '[DONE]') return;
      let event: AiChatStreamEvent;
      try {
        event = JSON.parse(payload) as AiChatStreamEvent;
      } catch {
        return;
      }
      if (event.type === 'delta' && typeof event.text === 'string' && event.text) {
        reply += event.text;
        handlers.onDelta(event.text);
        return;
      }
      if (event.type === 'done') {
        sawDone = true;
        if (typeof event.reply === 'string' && event.reply && !reply) {
          reply = event.reply;
          handlers.onDelta(event.reply);
        }
        latencyMs = typeof event.latencyMs === 'number' ? event.latencyMs : latencyMs;
        model = typeof event.model === 'string' ? event.model : model;
        profileId = typeof event.profileId === 'number' ? event.profileId : profileId;
        return;
      }
      if (event.type === 'error') {
        throw new HttpError(
          typeof event.message === 'string' ? event.message : '模型流式调用失败',
          0,
          'HTTP',
          event,
        );
      }
    };

    const takeNextEvent = (): boolean => {
      const separator = /\r\n\r\n|\r\n\n|\n\r\n|\n\n|\r\r/.exec(buffer);
      if (!separator) return false;
      const chunk = buffer.slice(0, separator.index);
      buffer = buffer.slice(separator.index + separator[0].length);
      consumeEvent(chunk);
      return true;
    };

    try {
      while (!sawDone) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value?.byteLength) {
          sawByte = true;
          clearTimeout(firstByteTimer);
        }
        buffer += decoder.decode(value, { stream: true });
        while (!sawDone && takeNextEvent()) {
          /* drain framed SSE events */
        }
        if (sawDone) {
          try {
            await reader.cancel();
          } catch {
            /* connection already closing */
          }
          break;
        }
      }
    } finally {
      reader.releaseLock();
    }
    if (!sawDone) {
      buffer += decoder.decode();
      if (buffer.trim()) consumeEvent(buffer);
    }
    if (!reply.trim()) {
      throw new HttpError(
        sawByte ? '模型未返回有效内容' : '流式响应超时，请改用普通输出或稍后重试',
        0,
        sawByte ? 'PARSE' : 'TIMEOUT',
      );
    }
    return {
      reply: reply.trim(),
      latencyMs: Math.max(1, latencyMs),
      model,
      profileId,
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (handlers.signal?.aborted) {
      throw new HttpError('Request cancelled', 0, 'CANCELLED', undefined, { cause: error });
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new HttpError('Request timed out', 0, 'TIMEOUT', undefined, { cause: error });
    }
    throw new HttpError('Unable to reach server', 0, 'NETWORK', undefined, { cause: error });
  } finally {
    controller.abort();
    clearTimeout(firstByteTimer);
    clearTimeout(timer);
    handlers.signal?.removeEventListener('abort', onAbort);
  }
}
