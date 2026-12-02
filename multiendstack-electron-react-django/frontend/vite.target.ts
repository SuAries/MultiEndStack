import type { UserConfig } from 'vite';

export const targetVite: {
  base?: string;
  define?: UserConfig['define'];
  defaultPort: number;
  server?: UserConfig['server'];
  preview?: UserConfig['preview'];
  buildInput?: Record<string, string>;
} = {
  base: './',
  defaultPort: 5173,
  define: {
    'import.meta.env.VITE_MULTIENDSTACK_DESKTOP_TARGET': JSON.stringify('electron'),
  },
};
