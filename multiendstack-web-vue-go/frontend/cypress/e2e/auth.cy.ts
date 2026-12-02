describe('authentication guard', () => {
  it('redirects anonymous users to login', () => {
    cy.visit('/dashboard');
    cy.location('pathname').should('eq', '/login');
  });
});
