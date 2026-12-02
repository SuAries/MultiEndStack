export default {
  e2e: {
    baseUrl: process.env.MULTIENDSTACK_APP_URL || process.env.CYPRESS_BASE_URL || 'http://127.0.0.1:5173',
    specPattern: 'cypress/e2e/**/*.cy.{js,mjs,ts}',
    supportFile: false,
    video: false,
  },
};
