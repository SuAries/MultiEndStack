import { errorMessage } from '../api';

export type FeedbackTone = 'error' | 'success' | 'warning' | 'info';

export interface FeedbackNotice {
  id: number;
  tone: FeedbackTone;
  title: string;
  message: string;
}

const TITLES: Record<FeedbackTone, string> = {
  error: '操作失败',
  success: '操作成功',
  warning: '请完善信息',
  info: '提示',
};

const DEFAULT_DURATIONS: Record<FeedbackTone, number> = {
  success: 3500,
  info: 3500,
  warning: 4500,
  error: 6000,
};

const MAX_NOTICES = 4;

let sequence = 0;
let notices: FeedbackNotice[] = [];
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function clearTimer(id: number): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
}

export const feedback = {
  getSnapshot(): FeedbackNotice | null {
    return notices[notices.length - 1] ?? null;
  },
  getNotices(): FeedbackNotice[] {
    return notices;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  show(input: {
    tone?: FeedbackTone;
    title?: string;
    message: string;
    duration?: number;
  }): FeedbackNotice {
    const tone = input.tone ?? 'info';
    const message = input.message.trim() || '未知错误';
    const existing = notices.find((item) => item.tone === tone && item.message === message);
    if (existing) {
      return existing;
    }
    const created: FeedbackNotice = {
      id: ++sequence,
      tone,
      title: input.title?.trim() || TITLES[tone],
      message,
    };
    const next = [...notices, created];
    while (next.length > MAX_NOTICES) {
      const evicted = next.shift();
      if (evicted) clearTimer(evicted.id);
    }
    notices = next;

    const duration = input.duration ?? DEFAULT_DURATIONS[tone];
    if (duration > 0) {
      timers.set(
        created.id,
        setTimeout(() => {
          feedback.dismiss(created.id);
        }, duration),
      );
    }
    emit();
    return created;
  },
  error(message: string, title?: string): FeedbackNotice {
    return feedback.show({ tone: 'error', message, title });
  },
  success(message: string, title?: string): FeedbackNotice {
    return feedback.show({ tone: 'success', message, title });
  },
  warning(message: string, title?: string): FeedbackNotice {
    return feedback.show({ tone: 'warning', message, title });
  },
  info(message: string, title?: string): FeedbackNotice {
    return feedback.show({ tone: 'info', message, title });
  },
  dismiss(id?: number): void {
    if (!notices.length) return;
    if (id === undefined) {
      feedback.clear();
      return;
    }
    const next = notices.filter((item) => item.id !== id);
    if (next.length === notices.length) return;
    clearTimer(id);
    notices = next;
    emit();
  },
  clear(): void {
    for (const id of timers.keys()) {
      clearTimer(id);
    }
    if (!notices.length) return;
    notices = [];
    emit();
  },
};

/** Normalize unknown errors, enqueue an accessible non-blocking toast, and return the message text. */
export function reportError(cause: unknown, title?: string): string {
  const message = typeof cause === 'string' ? cause : errorMessage(cause);
  feedback.error(message, title);
  return message;
}

/**
 * Client-side validation message helper.
 * By default only returns text for inline UI — avoids stacking extra notifications on form errors.
 * Pass `{ dialog: true }` when there is no inline surface to show the message.
 */
export function reportValidation(
  message: string,
  options?: { dialog?: boolean; title?: string },
): string {
  const text = message.trim() || '请检查表单后重试';
  if (options?.dialog) {
    feedback.warning(text, options.title ?? '请完善信息');
  }
  return text;
}

export function reportSuccess(message: string, title?: string): string {
  feedback.success(message, title);
  return message;
}
