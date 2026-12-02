const externalUrl = process.env.MULTIENDSTACK_APP_URL;
const baseUrl = (externalUrl || 'http://127.0.0.1:4173').replace(/\/$/, '');

module.exports = {
  ci: {
    collect: {
      url: [
        `${baseUrl}/login`,
        `${baseUrl}/dashboard`,
        `${baseUrl}/ai/chat`,
      ],
      ...(externalUrl
        ? {}
        : {
            startServerCommand: 'pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
            startServerReadyPattern: 'Local:',
            startServerReadyTimeout: 120000,
          }),
      numberOfRuns: 1,
    },
    assert: {
      assertions: {
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'categories:best-practices': ['warn', { minScore: 0.90 }],
        'categories:seo': ['error', { minScore: 0.90 }],
        'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['warn', { maxNumericValue: 0.1 }],
      },
    },
  },
};
