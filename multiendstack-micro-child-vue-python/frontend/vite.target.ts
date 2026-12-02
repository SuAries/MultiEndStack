import type { UserConfig } from 'vite';

const hostOrigin = process.env.MULTIENDSTACK_MICRO_HOST_ORIGIN || 'http://127.0.0.1:5173';

export const targetVite: {
  base?: string;
  define?: UserConfig['define'];
  defaultPort: number;
  server?: UserConfig['server'];
  preview?: UserConfig['preview'];
  buildInput?: Record<string, string>;
} = {
  defaultPort: 5174,
  define: {
    'import.meta.env.VITE_MULTIENDSTACK_MICRO_ROLE': JSON.stringify('child'),
  },
  server: {
    cors: { origin: hostOrigin, credentials: true },
  },
  preview: {
    cors: { origin: hostOrigin, credentials: true },
  },
};
