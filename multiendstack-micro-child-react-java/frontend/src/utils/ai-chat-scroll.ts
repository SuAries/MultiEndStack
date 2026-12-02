/** Pin an AI chat message list to the latest (bottom) message. */

export interface PinChatListOptions {
  /** Skip while the page-cache host is hidden (React). */
  skipIfHidden?: boolean;
  /** How long to keep following layout growth after activation. */
  followMs?: number;
}

/**
 * Scroll `list` to the bottom. Retries across frames and briefly follows
 * ResizeObserver so KeepAlive / `hidden` restore still lands on the latest turn.
 */
export function pinChatListToBottom(
  list: HTMLElement | null | undefined,
  options: PinChatListOptions = {},
): () => void {
  if (!list) return () => undefined;
  const followMs = options.followMs ?? 400;
  let stopped = false;

  const pin = () => {
    if (stopped) return;
    if (options.skipIfHidden) {
      const host = list.closest('.page-cache-host');
      if (host?.hasAttribute('hidden')) return;
    }
    // Prefer direct scrollTop — scrollIntoView can move ancestor workspaces.
    list.scrollTop = list.scrollHeight;
  };

  pin();
  requestAnimationFrame(() => {
    pin();
    requestAnimationFrame(pin);
  });
  const t1 = window.setTimeout(pin, 50);
  const t2 = window.setTimeout(pin, 160);
  const t3 = window.setTimeout(pin, 320);

  let observer: ResizeObserver | undefined;
  try {
    observer = new ResizeObserver(() => pin());
    observer.observe(list);
  } catch {
    /* ResizeObserver unavailable */
  }
  const stopTimer = window.setTimeout(() => {
    stopped = true;
    observer?.disconnect();
  }, followMs);

  return () => {
    stopped = true;
    window.clearTimeout(t1);
    window.clearTimeout(t2);
    window.clearTimeout(t3);
    window.clearTimeout(stopTimer);
    observer?.disconnect();
  };
}
