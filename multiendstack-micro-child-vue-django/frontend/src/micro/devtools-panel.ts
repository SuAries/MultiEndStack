import { microTraceSnapshot } from './trace';

const devtoolsEnabled =
  import.meta.env.DEV &&
  import.meta.env.VITE_FEATURE_MICRO_DEVTOOLS === 'true' &&
  import.meta.env.VITE_MULTIENDSTACK_MICRO_ROLE === 'host';

export function mountMicroDevtools(anchor: ParentNode) {
  if (!devtoolsEnabled) return () => {};
  const panel = document.createElement('aside');
  panel.className = 'multiendstack-micro-devtools';
  panel.setAttribute('aria-label', 'Micro DevTools');
  const title = document.createElement('h2');
  title.textContent = 'Micro DevTools';
  const list = document.createElement('pre');
  list.setAttribute('role', 'log');
  const refresh = () => {
    const rows = microTraceSnapshot();
    list.textContent = rows.length
      ? rows
          .map(
            (row) =>
              `${row.createdAt} [${row.direction}] ${row.type}\n${JSON.stringify(row.payload, null, 2)}`,
          )
          .join('\n---\n')
      : '（暂无事件）';
  };
  const timer = window.setInterval(refresh, 1500);
  refresh();
  panel.append(title, list);
  anchor.append(panel);
  return () => {
    window.clearInterval(timer);
    panel.remove();
  };
}