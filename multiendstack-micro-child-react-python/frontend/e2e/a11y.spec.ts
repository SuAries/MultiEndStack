import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const username = process.env.MULTIENDSTACK_ADMIN_USER || 'admin';
const password = process.env.MULTIENDSTACK_ADMIN_PASSWORD || '123456';

test.describe('Accessibility & SEO audit', () => {
  test('login page has <main> landmark, allows indexing, and passes WCAG AA axe audit', async ({
    page,
  }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });

    await expect(page.locator('main.login-page')).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test('mobile users page status filter combobox has accessible name and passes axe audit', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login', { waitUntil: 'networkidle' });

    await page.locator('input[autocomplete="username"]').fill(username);
    await page.locator('input[autocomplete="current-password"]').fill(password);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => !url.pathname.endsWith('/login'), { timeout: 15000 });

    await page.goto('/system/users', { waitUntil: 'networkidle' });
    await expect(page.locator('.filters')).toBeVisible();

    const comboboxes = page.locator('input[role="combobox"], [role="combobox"]');
    const count = await comboboxes.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const box = comboboxes.nth(i);
      const ariaLabel = await box.getAttribute('aria-label');
      const ariaLabelledBy = await box.getAttribute('aria-labelledby');
      expect(Boolean(ariaLabel?.trim() || ariaLabelledBy?.trim())).toBe(true);
    }

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
