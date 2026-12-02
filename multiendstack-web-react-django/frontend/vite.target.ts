import type { UserConfig } from 'vite';

/** Web default — desktop / micro overlays replace this file. */
export const targetVite: {
  base?: string;
  define?: UserConfig['define'];
  defaultPort: number;
  server?: UserConfig['server'];
  preview?: UserConfig['preview'];
  buildInput?: Record<string, string>;
} = {
  defaultPort: 5173,
};
