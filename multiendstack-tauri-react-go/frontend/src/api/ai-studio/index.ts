import { http } from '../../utils/http';
import type { AiCallView, AiKnowledgeView, AiPromptView, AiStudioToolView, Page } from '../types';

export function aiStudioPrompts() { return http.get<{ items: AiPromptView[] }>('/api/me/ai-studio/prompts'); }
export function createAiStudioPrompt(body: Pick<AiPromptView, 'name' | 'content' | 'variablesJson'>) {
  return http.post<AiPromptView>('/api/me/ai-studio/prompts', body);
}
export function saveAiStudioPrompt(id: number, body: Pick<AiPromptView, 'name' | 'content' | 'variablesJson'>) {
  return http.put<AiPromptView>(`/api/me/ai-studio/prompts/${id}`, body);
}
export function deleteAiStudioPrompt(id: number) { return http.delete<void>(`/api/me/ai-studio/prompts/${id}`); }
export function aiStudioKnowledge() { return http.get<{ items: AiKnowledgeView[] }>('/api/me/ai-studio/knowledge'); }
export function createAiStudioKnowledge(body: Pick<AiKnowledgeView, 'name' | 'sourceUri' | 'note'>) {
  return http.post<AiKnowledgeView>('/api/me/ai-studio/knowledge', body);
}
export function deleteAiStudioKnowledge(id: number) { return http.delete<void>(`/api/me/ai-studio/knowledge/${id}`); }
export function aiStudioCalls(page = 1, size = 20) {
  return http.get<Page<AiCallView>>(`/api/me/ai-studio/calls?${new URLSearchParams({ page: String(page), size: String(size) })}`);
}
export function createAiStudioCall(body: {
  profileId?: number | null; promptId?: number | null; model: string; status: string; latencyMs: number; errorMessage?: string | null;
}) {
  return http.post<AiCallView>('/api/me/ai-studio/calls', body);
}
export function aiStudioTools() { return http.get<{ items: AiStudioToolView[] }>('/api/me/ai-studio/tools'); }
