import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import { targetVite } from './vite.target.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const localLib = path.join(root, 'src/lib');
const sharedLib = path.join(root, '../../../shared/frontend-lib');
const resolvedLib = [localLib, sharedLib]
  .find(candidate => existsSync(path.join(candidate, 'react/index.tsx'))) ?? localLib;
const backend = process.env.MULTIENDSTACK_BACKEND_URL || 'http://127.0.0.1:8088';
const port = Number(process.env.MULTIENDSTACK_FRONTEND_PORT || targetVite.defaultPort);

/** Long-lived AI chat + unbuffered SSE through the Vite proxy. */
function apiProxy(): ProxyOptions {
  return {
    target: backend,
    changeOrigin: true,
    timeout: 210_000,
    proxyTimeout: 210_000,
    configure(proxy) {
      proxy.on('proxyRes', (proxyRes, _req, res) => {
        const contentType = String(proxyRes.headers['content-type'] ?? '');
        if (contentType.includes('text/event-stream')) {
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('X-Accel-Buffering', 'no');
          delete proxyRes.headers['content-encoding'];
          delete proxyRes.headers['content-length'];
        }
      });
    },
  };
}

export default defineConfig({
  base: targetVite.base,
  define: targetVite.define,
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@/lib', replacement: resolvedLib },
      { find: '@', replacement: path.join(root, 'src') },
    ],
  },
  server: {
    host: '127.0.0.1',
    port,
    strictPort: true,
    // AI chat may wait minutes on upstream models; do not cut the Vite proxy early.
    proxy: { '/api': apiProxy() },
    ...targetVite.server,
  },
  preview: {
    host: '127.0.0.1',
    proxy: { '/api': apiProxy() },
    ...targetVite.preview,
  },
  build: {
    emptyOutDir: true,
    manifest: true,
    rolldownOptions: {
      ...(targetVite.buildInput ? { input: targetVite.buildInput } : {}),
      output: {
        strictExecutionOrder: true,
        codeSplitting: {
          minSize: 20000,
          maxSize: 350000,
          groups: [{ name: 'vendor', test: /[\\/]node_modules[\\/]/ }],
        },
      },
    },
  },
});
