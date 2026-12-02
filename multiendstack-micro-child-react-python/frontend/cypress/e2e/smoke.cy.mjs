describe('MultiEndStack smoke & accessibility checks', () => {
  it('renders login page with <main> landmark and indexable robots meta', () => {
    cy.visit('/login');
    cy.get('main.login-page').should('be.visible');
    cy.get('meta[name="robots"][content*="noindex"]').should('not.exist');
  });

  it('logs in and verifies mobile users status filter combobox accessible name', () => {
    cy.viewport(390, 844);
    cy.visit('/login');
    cy.get('input[autocomplete="username"]').clear().type('admin');
    cy.get('input[autocomplete="current-password"]').clear().type('123456');
    cy.get('button[type="submit"]').click();
    cy.location('pathname').should('not.eq', '/login');

    cy.visit('/system/users');
    cy.get('.filters').should('be.visible');
    cy.get('input[role="combobox"], [role="combobox"]').each(($el) => {
      const label = $el.attr('aria-label') || $el.attr('aria-labelledby');
      expect(Boolean(label && label.trim())).to.equal(true);
    });
  });
});
