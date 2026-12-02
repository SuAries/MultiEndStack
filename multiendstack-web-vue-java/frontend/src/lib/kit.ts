export const valueIsArray = Array.isArray;
export const valueIsBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
export const valueIsNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
export const valueIsString = (value: unknown): value is string => typeof value === 'string';
export const valueIsFunction = (value: unknown): value is (...args: never[]) => unknown => typeof value === 'function';
export const valueIsObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
export function valueIsEmpty(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (value instanceof Map || value instanceof Set) return value.size === 0;
  if (valueIsObject(value) && Object.getPrototypeOf(value) === Object.prototype) return Object.keys(value).length === 0;
  return false;
}
export const valuesAreEmpty = (...values: unknown[]) => values.every(valueIsEmpty);
export const valueCopy = <T>(value: T): T => structuredClone(value);
export function valueMatches(left: unknown, right: unknown): boolean {
  const visited = new WeakMap<object, object>();
  function compare(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
    if (visited.has(a)) return visited.get(a) === b;
    visited.set(a, b);
    if (a instanceof Date && b instanceof Date) return Object.is(a.getTime(), b.getTime());
    if (a instanceof ArrayBuffer && b instanceof ArrayBuffer) return a.byteLength === b.byteLength && new Uint8Array(a).every((value,index) => value === new Uint8Array(b)[index]);
    if (a instanceof RegExp && b instanceof RegExp) return String(a) === String(b);
    if (a instanceof Map && b instanceof Map) return a.size === b.size && [...a].every(([key, value]) => b.has(key) && compare(value, b.get(key)));
    if (a instanceof Set && b instanceof Set) return a.size === b.size && [...a].every(value => b.has(value));
    if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) return a.byteLength === b.byteLength && new Uint8Array(a.buffer, a.byteOffset, a.byteLength).every((value, index) => value === new Uint8Array(b.buffer, b.byteOffset, b.byteLength)[index]);
    const keys = Reflect.ownKeys(a);
    return keys.length === Reflect.ownKeys(b).length && keys.every(key => Object.hasOwn(b, key) && compare(Reflect.get(a, key), Reflect.get(b, key)));
  }
  return compare(left, right);
}
export function fieldsPick<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]])) as Pick<T, K>;
}
export function fieldsOmit<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Omit<T, K> {
  const blocked = new Set<PropertyKey>(keys);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !blocked.has(key))) as Omit<T, K>;
}
export const fieldValues = <T, K extends keyof T>(rows: readonly T[], key: K): T[K][] => rows.map(row => row[key]);
export const sharedValues = <T>(left: readonly T[], right: readonly T[]): T[] => [...new Set(left)].filter(value => new Set(right).has(value));
export const hasEveryValue = <T>(parent: readonly T[], required: readonly T[]) => required.every(value => parent.includes(value));
export function rowsToTree<T extends { id: string | number; parentId?: string | number | null }>(rows: readonly T[]): Array<T & { children: unknown[] }> {
  const entries = new Map(rows.map(row => [row.id, { ...row, children: [] as unknown[] }]));
  if (entries.size !== rows.length) throw new Error('Tree IDs must be unique');
  const roots: Array<T & { children: unknown[] }> = [];
  for (const row of rows) {
    const seen = new Set<string | number>([row.id]);
    let parent = row.parentId;
    while (parent != null && entries.has(parent)) {
      if (seen.has(parent)) throw new Error('Tree contains a parent cycle');
      seen.add(parent); parent = entries.get(parent)!.parentId;
    }
    const node = entries.get(row.id)!;
    if (row.parentId == null || !entries.has(row.parentId)) roots.push(node);
    else entries.get(row.parentId)!.children.push(node);
  }
  return roots;
}
export function runAfterQuiet<A extends unknown[], R>(action: (...args: A) => R, milliseconds = 200) {
  let timer: ReturnType<typeof setTimeout> | undefined, latest: A | undefined;
  const cancel = () => { clearTimeout(timer); timer = undefined; latest = undefined; };
  const flush = (): R | undefined => { const args = latest; cancel(); return args ? action(...args) : undefined; };
  return { call: (...args: A) => { clearTimeout(timer); latest = args; timer = setTimeout(flush, Math.max(0, milliseconds)); }, cancel, flush, pending: () => timer !== undefined };
}
export function runAtMost<A extends unknown[]>(action: (...args: A) => void, milliseconds = 200) {
  let previous = -Infinity, timer: ReturnType<typeof setTimeout> | undefined, latest: A | undefined;
  const emit = () => { timer = undefined; previous = Date.now(); const args = latest; latest = undefined; if (args) action(...args); };
  return { call: (...args: A) => { latest = args; const remaining = milliseconds - (Date.now() - previous); if (remaining <= 0) { clearTimeout(timer); emit(); } else if (!timer) timer = setTimeout(emit, remaining); }, cancel: () => { clearTimeout(timer); timer = undefined; latest = undefined; } };
}
export function waitForTime(milliseconds: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(signal?.reason ?? new DOMException('Aborted', 'AbortError')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, Math.max(0, milliseconds));
    signal?.addEventListener('abort', abort, { once: true });
  });
}
export function createChannel<Events extends Record<string, unknown>>() {
  const listeners = new Map<keyof Events, Set<(value: Events[keyof Events]) => void>>();
  return {
    on<K extends keyof Events>(event: K, listener: (value: Events[K]) => void) {
      const group = listeners.get(event) ?? new Set<(value: Events[keyof Events]) => void>();
      group.add(listener as (value: Events[keyof Events]) => void);
      listeners.set(event, group);
      return () => { group.delete(listener as (value: Events[keyof Events]) => void); if (!group.size) listeners.delete(event); };
    },
    emit<K extends keyof Events>(event: K, value: Events[K]) {
      for (const listener of [...listeners.get(event) ?? []]) listener(value);
    },
    clear() { listeners.clear(); },
  };
}
export function createVault(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, prefix = 'multiendstack:') {
  return {
    read<T>(key: string, fallback: T): T { try { const entry = JSON.parse(storage.getItem(prefix + key) ?? 'null'); if (!entry || entry.version !== 1 || entry.expires != null && entry.expires <= Date.now()) return fallback; return entry.value as T; } catch { return fallback; } },
    write<T>(key: string, value: T, ttl?: number) { storage.setItem(prefix + key, JSON.stringify({ version: 1, expires: ttl === undefined ? null : Date.now() + ttl, value })); },
    remove(key: string) { storage.removeItem(prefix + key); },
  };
}
export const emailTextValid = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const phoneTextValid = (value: string) => /^1[3-9]\d{9}$/.test(value) || /^\+[1-9][\d -]{6,18}$/.test(value);
export function webAddressValid(value: string): boolean { try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; } }
export function textBefore(value: string, separator: string): string { const index = value.indexOf(separator); return index < 0 ? value : value.slice(0, index); }
export function textAfter(value: string, separator: string): string { const index = value.indexOf(separator); return index < 0 ? '' : value.slice(index + separator.length); }
export function textMasked(value: string, start = 3, count = 4): string { const parts = [...value]; return parts.slice(0,start).join('') + '*'.repeat(Math.min(count, Math.max(0,parts.length-start))) + parts.slice(start+count).join(''); }
export function bytesLabel(bytes: number, digits = 1): string { if (!Number.isFinite(bytes) || bytes < 0) throw new Error('Bytes must be non-negative'); if (!bytes) return '0 B'; const index = Math.max(0,Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)))); return `${Number((bytes / 1024 ** index).toFixed(digits))} ${['B','KiB','MiB','GiB','TiB'][index]}`; }
export function momentLabel(value: string | number | Date = Date.now(), options: Intl.DateTimeFormatOptions = {}, locale = 'zh-CN'): string { return new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', ...options }).format(new Date(value)); }
export function queryRead(value: string): Record<string, string | string[]> { const params = new URL(value, 'https://multiendstack.invalid').searchParams; return Object.fromEntries([...new Set(params.keys())].map(key => [key, params.getAll(key).length > 1 ? params.getAll(key) : params.get(key)!])); }
export function queryWrite(values: Record<string, string | number | boolean | readonly string[] | null | undefined>): string { const params = new URLSearchParams(); for (const [key,value] of Object.entries(values)) { if (value == null) continue; for (const item of Array.isArray(value) ? value : [value]) params.append(key, String(item)); } return params.toString(); }
export function formPayload(values: Record<string, string | number | boolean | Blob | null | undefined>): FormData { const form = new FormData(); for (const [key,value] of Object.entries(values)) if (value != null) form.append(key, value instanceof Blob ? value : String(value)); return form; }
export function colorShift(hex: string, amount: number): string { if (!/^#[\da-f]{6}$/i.test(hex) || !Number.isFinite(amount)) throw new Error('Expected #RRGGBB and a finite color shift'); return '#' + [1,3,5].map(index => { const color = parseInt(hex.slice(index,index+2),16); return Math.round(Math.max(0,Math.min(255,color + (amount >= 0 ? 255-color : color) * Math.max(-1,Math.min(1,amount))))).toString(16).padStart(2,'0'); }).join(''); }
export function colorGradient(): string { const values = crypto.getRandomValues(new Uint8Array(6)); const a = '#' + [...values.slice(0,3)].map(value => value.toString(16).padStart(2,'0')).join(''); const b = '#' + [...values.slice(3)].map(value => value.toString(16).padStart(2,'0')).join(''); return `linear-gradient(135deg, ${a}, ${b})`; }
export const classContains = (element: Element, name: string) => element.classList.contains(name);
export const classAdd = (element: Element, ...names: string[]) => element.classList.add(...names);
export const classRemove = (element: Element, ...names: string[]) => element.classList.remove(...names);
export const classSwitch = (element: Element, name: string, force?: boolean) => element.classList.toggle(name, force);
export function touchPointerPresent(): boolean { return typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches; }
export function watchElementBox(element: Element, listener: (entry: ResizeObserverEntry) => void): () => void { const observer = new ResizeObserver(entries => { for (const entry of entries) listener(entry); }); observer.observe(element); return () => observer.disconnect(); }
export function watchAppearance(listener: (dark: boolean) => void): () => void { const media = matchMedia('(prefers-color-scheme: dark)'); const changed = () => listener(media.matches); changed(); media.addEventListener('change', changed); return () => media.removeEventListener('change', changed); }
export function setDocumentAppearance(theme: 'light' | 'dark', target: HTMLElement = document.documentElement): void { target.dataset.theme = theme; target.style.colorScheme = theme; }
export async function clipboardWrite(value: string): Promise<void> { if (!globalThis.navigator?.clipboard) throw new Error('Clipboard requires a secure browser context'); await navigator.clipboard.writeText(value); }
export function externalPageOpen(value: string): Window | null { if (!webAddressValid(value)) throw new Error('Only HTTP(S) external URLs are allowed'); return window.open(value, '_blank', 'noopener,noreferrer'); }
export function payloadDownload(value: BlobPart, filename: string, mime = 'application/octet-stream'): void { const url = URL.createObjectURL(new Blob([value], { type: mime })); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
export async function addressDownload(value: string, filename: string, signal?: AbortSignal): Promise<void> { if (!webAddressValid(new URL(value,location.href).href)) throw new Error('Only HTTP(S) downloads are allowed'); const response = await fetch(value, { signal, credentials: 'omit' }); if (!response.ok) throw new Error(`Download failed (${response.status})`); payloadDownload(await response.blob(), filename); }
export function base64Download(value: string, filename: string): void { const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(value); if (!match) throw new Error('Expected a base64 data URL'); payloadDownload(Uint8Array.from(atob(match[2]!), character => character.charCodeAt(0)), filename, match[1]); }
export function svgMeasure(value: string): { width: string | null; height: string | null; viewBox: string | null } { const root = new DOMParser().parseFromString(value, 'image/svg+xml').documentElement; if (root.localName !== 'svg' || root.querySelector('parsererror')) throw new Error('Invalid SVG document'); return { width: root.getAttribute('width'), height: root.getAttribute('height'), viewBox: root.getAttribute('viewBox') }; }
export function componentInstallable<T extends object>(component: T, name: string): T & { install(app: { component(name: string, value: T): unknown }): void } { if (!name) throw new Error('Component name is required'); return Object.assign(component, { install(app: { component(name: string, value: T): unknown }) { app.component(name,component); } }); }
export function assetLoad(address: string, kind: 'script' | 'style' = 'script', origins = [location.origin]): Promise<HTMLElement> {
  const url = new URL(address,location.href); if (!origins.includes(url.origin) || !['http:','https:'].includes(url.protocol)) return Promise.reject(new Error('Untrusted asset origin'));
  return new Promise((resolve,reject) => { const element = kind === 'script' ? document.createElement('script') : document.createElement('link'); element.onload = () => resolve(element); element.onerror = () => { element.remove(); reject(new Error('Asset failed to load')); }; if (element instanceof HTMLScriptElement) { element.src = url.href; element.async = true; } else { element.rel = 'stylesheet'; element.href = url.href; } document.head.append(element); });
}
export function chartAttach(engine: { init(element: HTMLElement): { setOption(value: unknown): void; resize(): void; dispose(): void } }, element: HTMLElement, options: unknown) { const chart = engine.init(element); chart.setOption(options); const stop = watchElementBox(element, () => chart.resize()); return { update(value: unknown) { chart.setOption(value); }, dispose() { stop(); chart.dispose(); } }; }
export function watermarkCreate(text: string, container: HTMLElement = document.body) {
  const layer = document.createElement('div'); layer.setAttribute('aria-hidden','true'); Object.assign(layer.style, { position:'absolute', inset:'0', pointerEvents:'none', zIndex:'1000', overflow:'hidden' });
  const update = (value: string) => { const canvas = document.createElement('canvas'); canvas.width = 260; canvas.height = 180; const context = canvas.getContext('2d'); if (!context) throw new Error('Canvas is unavailable'); context.translate(130,90); context.rotate(-Math.PI/6); context.font = '14px sans-serif'; context.fillStyle = 'rgba(100,116,139,0.18)'; context.textAlign = 'center'; context.fillText(value,0,0); layer.style.backgroundImage = `url(${canvas.toDataURL()})`; };
  update(text); container.append(layer); return { update, remove() { layer.remove(); } };
}
