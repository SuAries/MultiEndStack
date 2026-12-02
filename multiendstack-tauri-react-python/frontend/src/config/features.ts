/** Feature flags for staged roadmap pages. Default off keeps templates free of empty shells. */
export const features = {
  observability: import.meta.env.VITE_FEATURE_OBSERVABILITY === 'true',
  microRegistry:
    import.meta.env.VITE_FEATURE_MICRO_REGISTRY === 'true' &&
    import.meta.env.VITE_MULTIENDSTACK_MICRO_ROLE === 'host',
  microDevtools:
    import.meta.env.DEV &&
    import.meta.env.VITE_FEATURE_MICRO_DEVTOOLS === 'true' &&
    import.meta.env.VITE_MULTIENDSTACK_MICRO_ROLE === 'host',
  microGray:
    import.meta.env.VITE_FEATURE_MICRO_GRAY === 'true' &&
    import.meta.env.VITE_MULTIENDSTACK_MICRO_ROLE === 'host',
  desktopDiag:
    import.meta.env.VITE_FEATURE_DESKTOP_DIAG === 'true' &&
    (import.meta.env.VITE_MULTIENDSTACK_DESKTOP_TARGET === 'tauri' ||
      import.meta.env.VITE_MULTIENDSTACK_DESKTOP_TARGET === 'electron'),
  desktopNative:
    import.meta.env.VITE_FEATURE_DESKTOP_NATIVE === 'true' &&
    (import.meta.env.VITE_MULTIENDSTACK_DESKTOP_TARGET === 'tauri' ||
      import.meta.env.VITE_MULTIENDSTACK_DESKTOP_TARGET === 'electron'),
  desktopLocalFirst:
    import.meta.env.VITE_FEATURE_DESKTOP_LOCAL_FIRST === 'true' &&
    (import.meta.env.VITE_MULTIENDSTACK_DESKTOP_TARGET === 'tauri' ||
      import.meta.env.VITE_MULTIENDSTACK_DESKTOP_TARGET === 'electron'),
  aiStudio: import.meta.env.VITE_FEATURE_AI_STUDIO === 'true',
  plugins: import.meta.env.VITE_FEATURE_PLUGINS === 'true',
  webhooks: import.meta.env.VITE_FEATURE_WEBHOOKS === 'true',
  messageChannel: import.meta.env.VITE_FEATURE_MESSAGE_CHANNEL === 'true',
} as const;