import {
  FormEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AI_CHAT_STYLES,
  DEFAULT_AI_CHAT_STYLE,
  api,
  findAiChatStyle,
  type AiChatStyleId,
  type AiChatTurn,
  type AiProfile,
} from '@/api';
import { reportError } from '@/utils/feedback';
import { findAiProvider } from '@/api/ai-providers';
import {
  loadAiChatMemory,
  saveAiChatMemory,
  type AiChatOutputMode,
} from '@/utils/ai-chat-memory';
import { pinChatListToBottom } from '@/utils/ai-chat-scroll';
import { renderMarkdown } from '@/utils/markdown';
import { admin } from '@/store/session';
import { AppDialog } from '@/components/AppDialog';
import { UiButton, UiEmpty, UiSelect, UiSpin, UiTextarea } from '@/ui';

interface ChatMessage extends AiChatTurn {
  id: number;
  pending?: boolean;
}

function userInk(id: AiChatStyleId): string {
  return id === 'bing' ||
    id === 'imessage' ||
    id === 'blue' ||
    id === 'lofi' ||
    id === 'red' ||
    id === 'dark'
    ? '#fff'
    : '#111';
}

export function AiChatPage() {
  const location = useLocation();
  const userId = admin.getSnapshot().user?.id ?? '';
  const restored = useMemo(() => (userId ? loadAiChatMemory(userId) : null), [userId]);
  const [profiles, setProfiles] = useState<AiProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(
    restored?.selectedProfileId ?? null,
  );
  const [chatStyle, setChatStyle] = useState<AiChatStyleId>(
    restored?.chatStyle ?? DEFAULT_AI_CHAT_STYLE,
  );
  const [outputMode, setOutputMode] = useState<AiChatOutputMode>(
    restored?.outputMode ?? 'normal',
  );
  const [stylePickerOpen, setStylePickerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState(restored?.draft ?? '');
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    restored ? restored.messages.map((item) => ({ ...item })) : [],
  );
  const listRef = useRef<HTMLDivElement | null>(null);
  const sequence = useRef(restored ? Math.max(0, restored.nextId - 1) : 0);
  const hydrated = useRef(false);
  const requestAbort = useRef<AbortController | null>(null);
  const stopPin = useRef<(() => void) | null>(null);
  const canRead = admin.can('ai:read');
  const currentStyle = findAiChatStyle(chatStyle);

  const enabledProfiles = useMemo(() => profiles.filter((item) => item.enabled), [profiles]);
  const profileOptions = useMemo(
    () =>
      enabledProfiles.map((item) => ({
        label: `${item.name} · ${item.model}`,
        value: String(item.id),
      })),
    [enabledProfiles],
  );
  const currentProfile =
    enabledProfiles.find((item) => item.id === selectedProfileId) ?? enabledProfiles[0] ?? null;

  function persist(
    nextMessages: ChatMessage[] = messages,
    nextDraft: string = draft,
    nextProfileId: number | null = selectedProfileId,
    nextStyle: AiChatStyleId = chatStyle,
    nextOutputMode: AiChatOutputMode = outputMode,
  ) {
    if (!userId || !hydrated.current) return;
    saveAiChatMemory(userId, {
      messages: nextMessages,
      selectedProfileId: nextProfileId,
      draft: nextDraft,
      nextId: sequence.current + 1,
      chatStyle: nextStyle,
      outputMode: nextOutputMode,
    });
  }

  async function load() {
    setLoading(true);
    try {
      const data = await api.aiProfiles();
      setProfiles(data.profiles);
      setSelectedProfileId((current) => {
        const savedStillValid =
          current != null && data.profiles.some((item) => item.id === current && item.enabled);
        if (savedStillValid) return current;
        const preferred =
          data.profiles.find((item) => item.id === data.activeProfileId && item.enabled) ??
          data.profiles.find((item) => item.enabled && item.isDefault) ??
          data.profiles.find((item) => item.enabled) ??
          null;
        return preferred?.id ?? null;
      });
      hydrated.current = true;
    } catch (cause) {
      reportError(cause);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    return () => requestAbort.current?.abort();
  }, []);

  useEffect(() => {
    if (!hydrated.current || sending) return;
    persist();
  }, [messages, draft, selectedProfileId, chatStyle, outputMode, userId, sending]);

  function scrollToBottom() {
    stopPin.current?.();
    stopPin.current = pinChatListToBottom(listRef.current, { skipIfHidden: true });
  }

  useEffect(() => {
    if (loading) return;
    scrollToBottom();
  }, [messages, loading]);

  // Returning via route or page-cache unhide — always pin to latest.
  useEffect(() => {
    if (loading) return;
    if (location.pathname !== '/ai/chat') return;
    scrollToBottom();
  }, [location.pathname, loading]);

  useEffect(() => {
    if (loading) return;
    const node = listRef.current;
    if (!node) return;
    const host = node.closest('.page-cache-host');
    scrollToBottom();
    if (!host) return;
    const observer = new MutationObserver(() => {
      if (!host.hasAttribute('hidden')) scrollToBottom();
    });
    observer.observe(host, { attributes: true, attributeFilter: ['hidden'] });
    return () => {
      observer.disconnect();
      stopPin.current?.();
      stopPin.current = null;
    };
  }, [loading]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (!canRead || sending) return;
    const text = draft.trim();
    if (!text) return;
    if (!currentProfile) {
      reportError('请先在 AI 接口设置中配置并启用模型');
      return;
    }
    const history: AiChatTurn[] = messages
      .filter((item) => !item.pending)
      .map((item) => ({ role: item.role, content: item.content }));
    const userMessage: ChatMessage = { id: ++sequence.current, role: 'user', content: text };
    const pendingId = ++sequence.current;
    const pending: ChatMessage = {
      id: pendingId,
      role: 'assistant',
      content: '正在思考…',
      pending: true,
    };
    persist();
    setMessages([...messages, userMessage, pending]);
    setDraft('');
    setSending(true);
    const request = {
      message: text,
      profileId: currentProfile.id,
      history,
    };
    const controller = new AbortController();
    requestAbort.current = controller;
    const patchPending = (content: string, pending: boolean) => {
      setMessages((prev) => prev.map((item) =>
        item.id === pendingId ? { ...item, content, pending } : item,
      ));
    };
    let assembled = '';
    try {
      if (outputMode === 'stream') {
        const result = await api.aiChatStream(request, {
          signal: controller.signal,
          onFallback: () => patchPending('流式输出中断，正在改用普通输出…', true),
          onDelta: (chunk) => {
            assembled += chunk;
            patchPending(assembled, true);
          },
        });
        patchPending(result.reply, false);
      } else {
        const result = await api.aiChat(request, controller.signal);
        patchPending(result.reply, false);
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (assembled.trim()) {
        patchPending(assembled.trim(), false);
      } else {
        setMessages(messages);
        setDraft(text);
        reportError(cause);
      }
    } finally {
      requestAbort.current = null;
      setSending(false);
    }
  }

  function chooseOutputMode(mode: AiChatOutputMode) {
    if (sending || outputMode === mode) return;
    setOutputMode(mode);
    persist(messages, draft, selectedProfileId, chatStyle, mode);
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.tagName !== 'TEXTAREA') return;
    event.preventDefault();
    void send();
  }

  function clearChat() {
    if (sending) return;
    setMessages([]);
    persist([], draft, selectedProfileId, chatStyle);
  }

  function pickStyle(id: AiChatStyleId) {
    setChatStyle(id);
    setStylePickerOpen(false);
    persist(messages, draft, selectedProfileId, id);
  }

  if (loading) {
    return (
      <section className="ai-chat">
        <header className="page-heading">
          <h1>AI 对话</h1>
          <p>使用已配置的 AI 接口进行多轮对话。可切换普通/流式输出与 Chat 风格；对话会保留在本机。</p>
        </header>
        <div className="status-line" role="status">
          <UiSpin /> 正在加载 AI 配置…
        </div>
      </section>
    );
  }

  if (!enabledProfiles.length) {
    return (
      <section className="ai-chat">
        <header className="page-heading">
          <h1>AI 对话</h1>
          <p>使用已配置的 AI 接口进行多轮对话。可切换普通/流式输出与 Chat 风格；对话会保留在本机。</p>
        </header>
        <UiEmpty description="还没有可用的 AI 配置">
          <p className="field-hint">请先到 AI 接口设置中新增并启用至少一个配置，再回来对话。</p>
          <Link className="ai-chat-link" to="/ai/settings">
            前往 AI 接口设置
          </Link>
        </UiEmpty>
      </section>
    );
  }

  return (
    <section className="ai-chat">
      <header className="page-heading">
        <h1>AI 对话</h1>
        <p>使用已配置的 AI 接口进行多轮对话。可切换普通/流式输出与 Chat 风格；对话会保留在本机。</p>
      </header>

      <div className="ai-chat-shell panel" data-chat-style={chatStyle}>
        <header className="ai-chat-toolbar">
          <label className="field ai-chat-profile">
            <span>当前模型</span>
            <UiSelect
              value={selectedProfileId == null ? '' : String(selectedProfileId)}
              aria-label="选择 AI 配置"
              options={profileOptions}
              disabled={sending}
              onChange={(value) => setSelectedProfileId(value ? Number(value) : null)}
            />
          </label>
          {currentProfile ? (
            <div className="ai-chat-meta">
              <span className="tag">{findAiProvider(currentProfile.providerId).name}</span>
              <span className="field-hint">{currentProfile.model}</span>
              <span className="tag">{currentStyle.label}</span>
            </div>
          ) : null}
          <div className="ai-chat-style-actions">
            <UiButton kind="default" disabled={sending} onClick={() => setStylePickerOpen(true)}>
              切换 Chat 风格
            </UiButton>
            <UiButton kind="default" disabled={sending || !messages.length} onClick={clearChat}>
              清空对话
            </UiButton>
          </div>
        </header>

        <div ref={listRef} className="ai-chat-list" aria-live="polite">
          {!messages.length ? (
            <p className="ai-chat-placeholder">
              从下方输入问题开始对话。系统会附带当前配置的系统提示词。
            </p>
          ) : null}
          {messages.map((item) => (
            <article
              key={item.id}
              className="ai-chat-bubble"
              data-role={item.role}
              data-pending={item.pending ? 'true' : 'false'}
            >
              <header>{item.role === 'user' ? '我' : '助手'}</header>
              {item.role === 'assistant' && !item.pending ? (
                <div
                  className="ai-chat-markdown"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(item.content) }}
                />
              ) : (
                <p>{item.content}</p>
              )}
            </article>
          ))}
        </div>

        <form className="ai-chat-composer" onSubmit={send}>
          <div onKeyDown={onComposerKeyDown}>
            <UiTextarea
              value={draft}
              rows={3}
              aria-label="对话输入"
              placeholder="输入消息，Enter 发送（Shift+Enter 换行可在输入框内完成）"
              disabled={sending}
              onChange={setDraft}
            />
          </div>
          <div className="ai-chat-actions">
            <div className="ai-chat-actions-left">
              <div className="ai-chat-output-mode" role="group" aria-label="输出模式">
                <button
                  type="button"
                  data-active={outputMode === 'normal' ? 'true' : 'false'}
                  disabled={sending}
                  onClick={() => chooseOutputMode('normal')}
                >
                  普通输出
                </button>
                <button
                  type="button"
                  data-active={outputMode === 'stream' ? 'true' : 'false'}
                  disabled={sending}
                  onClick={() => chooseOutputMode('stream')}
                >
                  流式输出
                </button>
              </div>
              <Link className="field-hint" to="/ai/settings">
                管理接口配置
              </Link>
            </div>
            <UiButton
              kind="primary"
              htmlType="submit"
              loading={sending}
              disabled={sending || !draft.trim()}
            >
              发送
            </UiButton>
          </div>
        </form>
      </div>

      {stylePickerOpen ? (
        <AppDialog
          title="选择 Chat 风格"
          className="ai-chat-style-dialog"
          width={720}
          onClose={() => setStylePickerOpen(false)}
        >
          <p className="field-hint">
            风格来自 vue-pure-admin ChatAI 示例的视觉迁移，仅影响本页外观，不影响模型与记忆。
          </p>
          <div className="ai-chat-style-grid" role="listbox" aria-label="Chat 风格列表">
            {AI_CHAT_STYLES.map((item) => (
              <button
                key={item.id}
                type="button"
                className="ai-chat-style-card"
                role="option"
                aria-selected={chatStyle === item.id}
                data-active={chatStyle === item.id ? 'true' : 'false'}
                onClick={() => pickStyle(item.id)}
              >
                <div
                  className="ai-chat-style-preview"
                  style={
                    {
                      ['--preview-canvas']: item.preview.canvas,
                      ['--preview-user']: item.preview.user,
                      ['--preview-assistant']: item.preview.assistant,
                      ['--preview-user-ink']: userInk(item.id),
                    } as CSSProperties
                  }
                >
                  <span data-role="assistant">助手预览</span>
                  <span data-role="user">我的消息</span>
                </div>
                <strong>{item.label}</strong>
                <p>{item.description}</p>
              </button>
            ))}
          </div>
          <footer className="dialog-actions">
            <UiButton kind="default" onClick={() => setStylePickerOpen(false)}>
              关闭
            </UiButton>
          </footer>
        </AppDialog>
      ) : null}
    </section>
  );
}
