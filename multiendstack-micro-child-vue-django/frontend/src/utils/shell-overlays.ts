/** Coordinate exclusive shell overlays (search dialog vs appearance panel). */
const CLOSE_EVENT = 'multiendstack:close-shell-overlays';
const OPEN_SEARCH = 'multiendstack:open-search';
const OPEN_APPEARANCE = 'multiendstack:open-appearance';

export function closeShellOverlays(except?: 'search' | 'appearance'): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CLOSE_EVENT, { detail: { except } }));
}

export function onCloseShellOverlays(
  handler: (except?: 'search' | 'appearance') => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<{ except?: 'search' | 'appearance' }>).detail;
    handler(detail?.except);
  };
  window.addEventListener(CLOSE_EVENT, listener);
  return () => window.removeEventListener(CLOSE_EVENT, listener);
}

export function emitOpenSearch(): void {
  closeShellOverlays('search');
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_SEARCH));
}

export function emitOpenAppearance(): void {
  closeShellOverlays('appearance');
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_APPEARANCE));
}

export function onOpenSearch(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(OPEN_SEARCH, handler);
  return () => window.removeEventListener(OPEN_SEARCH, handler);
}

export function onOpenAppearance(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(OPEN_APPEARANCE, handler);
  return () => window.removeEventListener(OPEN_APPEARANCE, handler);
}
