import type { UserConfig } from 'vite';

export const targetVite: {
  base?: string;
  define?: UserConfig['define'];
  defaultPort: number;
  server?: UserConfig['server'];
  preview?: UserConfig['preview'];
  buildInput?: Record<string, string>;
} = {
  defaultPort: 5173,
  define: {
    'import.meta.env.VITE_MULTIENDSTACK_MICRO_ROLE': JSON.stringify('host'),
  },
  buildInput: {
    main: 'index.html',
    microHost: 'micro-host.html',
  },
};
