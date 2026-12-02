import microApp from '@micro-zoe/micro-app';
import { admin } from '../core/session';
import { mountMicroDevtools } from './devtools-panel';
import { recordMicroTrace } from './trace';
import './host.css';

const grayEnabled = import.meta.env.VITE_FEATURE_MICRO_GRAY === 'true';

const name = 'multiendstack-child';
const settings = import.meta.env;
const childUrl = new URL(settings.VITE_MICRO_CHILD_URL || 'http://127.0.0.1:5174/');
const allowedOrigin = new URL(settings.VITE_MICRO_ALLOWED_ORIGIN || childUrl.origin).origin;
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(childUrl.hostname);
if (childUrl.origin === 'null' || childUrl.origin !== allowedOrigin || childUrl.username || childUrl.password || childUrl.hash || !(childUrl.protocol === 'https:' || (childUrl.protocol === 'http:' && loopback))) throw new Error('Child URL must match the configured HTTPS or loopback origin');
microApp.start();
const container = document.getElementById('app')!;
container.classList.add('multiendstack-micro-host');
const header = document.createElement('header');
const logo = document.createElement('img');
logo.src = '/assets/logo.svg'; logo.alt = 'MultiEndStack'; logo.width = 32; logo.height = 32;
const brand = document.createElement('div');
brand.className = 'mh-brand';
const title = document.createElement('h1'); title.textContent = '应用工作台';
const subtitle = document.createElement('p');
subtitle.className = 'mh-subtitle';
subtitle.textContent = '微前端子应用托管与联调';
brand.append(title, subtitle);
const link = document.createElement('a'); link.href = '/'; link.textContent = '返回管理台';
header.append(logo, brand, link);
const status = document.createElement('p'); status.setAttribute('role', 'status'); status.className = 'mh-status-idle'; status.textContent = '正在确认登录状态…';
const controls = document.createElement('nav'); controls.setAttribute('aria-label', '子应用操作');
const outlet = document.createElement('section'); outlet.setAttribute('aria-label', '子应用');
container.append(header, status, controls, outlet);
let mounted = false;
let child: HTMLElement | undefined;
const buttons: HTMLButtonElement[] = [];
function setStatus(message: string, tone: 'idle' | 'ok' | 'warn' = 'ok') {
  status.textContent = message;
  status.className = tone === 'warn' ? 'mh-status-warn' : tone === 'idle' ? 'mh-status-idle' : '';
}
function button(label: string, action: () => void, primary = false) {
  const element = document.createElement('button'); element.type = 'button'; element.textContent = label;
  if (primary) element.classList.add('mh-primary');
  element.addEventListener('click', action); controls.append(element); buttons.push(element); return element;
}
function context() {
  const state = admin.getSnapshot();
  // Context improves presentation; the child's own session and backend authorize every API call.
  return { type: 'multiendstack:context', theme: state.settings.theme, permissions: state.user?.permissions ?? [], displayName: state.user?.displayName ?? '', revision: Date.now() };
}
async function probeHealth(url: string) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { method: 'GET', mode: 'cors', cache: 'no-store', signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeout);
  }
}
async function resolveChildEntry() {
  if (!grayEnabled) return childUrl.href;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}micro-apps.json`, { cache: 'no-store' });
    if (!response.ok) return childUrl.href;
    const payload = (await response.json()) as { apps?: Array<{ entry?: string; healthUrl?: string; grayPercent?: number; fallbackUrl?: string }> };
    const config = payload.apps?.[0];
    if (!config?.healthUrl) return childUrl.href;
    const healthy = await probeHealth(config.healthUrl);
    recordMicroTrace('bus', 'gray:health', { healthy, healthUrl: config.healthUrl });
    if (healthy) return config.entry || childUrl.href;
    return config.fallbackUrl || childUrl.href;
  } catch (error) {
    recordMicroTrace('bus', 'gray:error', { message: error instanceof Error ? error.message : String(error) });
    return childUrl.href;
  }
}
function pushContext() {
  const payload = context();
  recordMicroTrace('host-to-child', 'multiendstack:context', payload);
  microApp.setData(name, payload);
}
function mount() {
  if (child || !admin.getSnapshot().user) return;
  void (async () => {
    const entry = await resolveChildEntry();
    child = document.createElement('micro-app');
    child.setAttribute('name', name);
    child.setAttribute('url', entry);
    child.setAttribute('iframe', '');
    child.setAttribute('destroy', '');
    child.addEventListener('mounted', () => {
      mounted = true;
      setStatus(grayEnabled ? `子应用已挂载 · ${entry}` : '子应用已挂载', 'ok');
      pushContext();
    });
    child.addEventListener('unmount', () => {
      mounted = false;
      setStatus('子应用已卸载', 'idle');
    });
    child.addEventListener('error', () => {
      setStatus(grayEnabled ? '子应用加载失败，已尝试 fallback 配置' : '子应用加载失败，请检查部署地址后重新挂载', 'warn');
      recordMicroTrace('bus', 'child:error', { entry });
    });
    outlet.append(child);
  })();
}
async function unmount() {
  if (child) { await microApp.unmountApp(name, { destroy: true }); child.remove(); child = undefined; mounted = false; setStatus('子应用已卸载', 'idle'); }
}
button('挂载子应用', mount, true);
button('卸载子应用', () => { void unmount(); });
button('打开个人资料', () => { if (mounted) void microApp.router.push({ name, path: '/profile' }); });
button('发送工作台信息', () => {
  if (mounted) pushContext();
});
const childMessage = (data: Record<string, unknown>) => {
  recordMicroTrace('child-to-host', String(data.type || 'unknown'), data);
  if (data.type === 'multiendstack:ready' && typeof data.path === 'string') setStatus('子应用就绪 · ' + data.path.slice(0, 100), 'ok');
};
microApp.addDataListener(name, childMessage);
const unsubscribe = admin.subscribe(() => {
  if (admin.getSnapshot().user) {
    for (const element of buttons) element.disabled = false;
    if (mounted) pushContext();
    else setStatus('已登录，可挂载子应用', 'idle');
  }
  else { for (const element of buttons) element.disabled = true; void unmount(); setStatus('请先返回管理台登录，再打开工作台', 'warn'); }
});
const teardownDevtools = mountMicroDevtools(container);
await admin.bootstrap().catch(() => {});
if (admin.getSnapshot().user) mount();
else { for (const element of buttons) element.disabled = true; status.textContent = '请先返回管理台登录，再打开工作台'; }
window.addEventListener('pagehide', () => {
  teardownDevtools();
  unsubscribe();
  microApp.removeDataListener(name, childMessage);
  void unmount();
}, { once: true });
