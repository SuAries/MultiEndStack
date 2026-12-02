import { setDocumentAppearance } from '@/lib/kit';
import { clearAiChatMemory } from '../utils/ai-chat-memory';
import { applyAppearanceExtras, readAppearanceExtras } from '../utils/appearance';

/** Remap legacy low-contrast accents that fail WCAG AA with white label text. */
const ACCENT_UPGRADE: Record<string, string> = {
  '#10b981': '#065f46',
  '#059669': '#065f46',
  '#1677ff': '#1d4ed8',
  '#7c5cfc': '#5b21b6',
  '#6d28d9': '#5b21b6',
  '#e58b25': '#9a3412',
  '#c2410c': '#9a3412',
  '#dc536b': '#9f1239',
  '#be123c': '#9f1239',
};
import { pagePermissions } from '../utils/navigation';
import {
  api,
  onUnauthorized,
  refreshCsrf,
  runtime,
  type AdminUser,
  type Menu,
  type PageSettings,
} from '../api';

export interface AdminState {
  user: AdminUser | null;
  menus: Menu[];
  settings: PageSettings;
  ready: boolean;
}
const defaults: PageSettings = {
  theme: 'light',
  accent: '#065f46',
  layout: 'vertical',
  tags: true,
  dense: false,
};
const SESSION_HINT_KEY = 'multiendstack:session-hint';
let state: AdminState = { user: null, menus: [], settings: defaults, ready: false };
let generation = 0;
let identityEpoch = 0;
const listeners = new Set<() => void>();

export function hasSessionHint(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionHint(active: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (active) localStorage.setItem(SESSION_HINT_KEY, '1');
    else localStorage.removeItem(SESSION_HINT_KEY);
  } catch {}
}

export const admin = {
  getSnapshot: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  can(permission: string) {
    return state.user?.permissions.includes(permission) ?? false;
  },
  clear() {
    generation++;
    identityEpoch++;
    writeSessionHint(false);
    clearAiChatMemory(state.user?.id);
    runtime.session.clear();
    state = { user: null, menus: [], settings: defaults, ready: true };
    applySettings(defaults);
    emit();
  },
  markAnonymous() {
    if (state.user) return;
    generation++;
    writeSessionHint(false);
    runtime.session.clear();
    state = { user: null, menus: [], settings: defaults, ready: true };
    applySettings(defaults);
    emit();
  },
  async refresh() {
    const current = ++generation;
    const { user } = await api.me();
    const [menus, settings] = await Promise.all([api.menus(), api.settings()]);
    if (current !== generation) return;
    writeSessionHint(true);
    runtime.session.set({ ...user, name: user.displayName });
    state = { user, menus, settings, ready: true };
    applySettings(settings);
    emit();
  },
  async bootstrap() {
    try {
      await refreshCsrf();
      await admin.refresh();
    } catch (error) {
      if (!state.ready) admin.clear();
      throw error;
    }
  },
  async saveSettings(settings: PageSettings) {
    const userId = state.user?.id;
    const epoch = identityEpoch;
    const saved = await api.saveSettings(settings);
    if (epoch !== identityEpoch || state.user?.id !== userId) return;
    state = { ...state, settings: saved };
    applySettings(saved);
    emit();
  },
};
function emit() {
  for (const listener of listeners) listener();
}
export function applySettings(settings: PageSettings) {
  if (typeof document === 'undefined') return;
  const resolvedAccent = ACCENT_UPGRADE[settings.accent.toLowerCase()] ?? settings.accent;
  if (resolvedAccent !== settings.accent) {
    state = { ...state, settings: { ...settings, accent: resolvedAccent } };
  }
  setDocumentAppearance(settings.theme);
  document.documentElement.style.setProperty('--accent', resolvedAccent);
  document.documentElement.style.setProperty('--el-color-primary', resolvedAccent);
  const channels = [1, 3, 5].map((index) => parseInt(resolvedAccent.slice(index, index + 2), 16));
  for (const amount of [3, 5, 7, 8, 9]) {
    document.documentElement.style.setProperty(
      `--el-color-primary-light-${amount}`,
      `rgb(${channels.map((value) => Math.round(value + ((255 - value) * amount) / 10)).join(',')})`,
    );
  }
  document.documentElement.dataset.dense = String(settings.dense);
  document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  document.documentElement.setAttribute('theme-mode', settings.theme);
  if (settings.theme === 'dark') document.body.setAttribute('arco-theme', 'dark');
  else document.body.removeAttribute('arco-theme');
  const rgb = channels.join(',');
  for (const level of [5, 6, 7])
    document.documentElement.style.setProperty(`--primary-${level}`, rgb);
  applyAppearanceExtras(readAppearanceExtras());
}
onUnauthorized(() => admin.clear());
export { pagePermissions } from '../utils/navigation';
export function allowedMenu(menu: Menu) {
  const permission = pagePermissions[menu.pageKey];
  return (!menu.permission || admin.can(menu.permission)) && (!permission || admin.can(permission));
}
export { returnPath as safeReturnPath, validPassword as validatePassword } from '../utils/auth';
