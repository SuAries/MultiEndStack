import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    baseUrl: process.env.MULTIENDSTACK_APP_URL || process.env.CYPRESS_BASE_URL || 'http://127.0.0.1:5173',
    supportFile: false,
    video: false,
  },
});
