/** Compact console lines aligned with Vite / Java `[multiendstack]` output. */
function stamp() {
  return new Date().toLocaleTimeString('en-US', { hour12: true });
}

export function info(message) {
  console.log(`${stamp()} [multiendstack] ${message}`);
}

export function error(message, cause) {
  console.error(`${stamp()} [multiendstack] 错误 · ${message}`);
  if (cause?.stack) console.error(cause.stack.split('\n').slice(0, 8).join('\n'));
}
