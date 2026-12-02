export {};

declare global {
  interface Window {
    __MULTIENDSTACK__?: Record<string, unknown>;
  }
}
