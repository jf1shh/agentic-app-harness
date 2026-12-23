import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const audit = (page: Page) =>
  new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();

test.describe('BDD Spec: Try to break it', () => {
  test('Given the portfolio home page, When the visitor follows "Try to break it", Then the bug picker opens', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Try to break it' }).click();
    await expect(page).toHaveURL(/\/break-it\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Try to break it' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Bugs' }).getByRole('link')).toHaveCount(35);
  });

  test('Given a bug the harness blocks, When it is planted, Then the replay ends on Blocked with its recorded output', async ({ page }) => {
    await page.goto('/break-it/');
    await page.getByRole('link', { name: 'An altered answer keeps its tamper-proof seal' }).click();
    await page.getByRole('button', { name: 'Plant this bug' }).click();
    const verdict = page.locator('.bi-verdict');
    await expect(verdict).toContainText('Blocked');
    await expect(verdict).toContainText('Stopped by Unit tests');
    await expect(verdict).toContainText('binds the actual answer and citation content');
    await expect(verdict).toContainText('Recorded result');
    await expect(verdict).not.toContainText('Live:');
  });

  test('Given a bug that got through, When the filter and replay are used, Then the page says so and why', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/break-it/');
    await page.getByRole('button', { name: /^Got through/ }).click();
    const bugs = page.getByRole('navigation', { name: 'Bugs' }).getByRole('link');
    await expect(bugs).toHaveCount(2);
    await bugs.first().click();
    await page.getByRole('button', { name: 'Plant this bug' }).click();
    await expect(page.locator('.bi-verdict')).toContainText('Got through');
    await expect(page.locator('.bi-verdict')).toContainText('does not run browser tests');
    expect((await audit(page)).violations).toEqual([]);
  });

  test('Given a link to one bug, When it opens and the address then changes, Then the page follows both times', async ({ page }) => {
    await page.goto('/break-it/#lesson-committed-credential');
    await expect(page.locator('#bug-heading')).toHaveText('A cloud access key is committed to the code');
    await page.evaluate(() => { window.location.hash = 'guardrail-viewport-no-zoom'; });
    await expect(page.locator('#bug-heading')).toHaveText('Phone users cannot zoom in');
  });

  test('Given the live line tester, When the bad line is fixed and another typed, Then the verdict follows the text', async ({ page }) => {
    await page.goto('/break-it/');
    const input = page.getByLabel('Your code');
    const result = page.locator('.bi-tester-result');
    await expect(result).toContainText('unpinned-deps');
    await input.fill('"react": "19.3.0",');
    await expect(result).toContainText('No line rule matches');
    await input.fill('const user = data as any;');
    await expect(result).toContainText('explicit-any');
  });

  test('Given a rule bug has been planted, When audited by axe, Then there are zero WCAG AA violations and the live rule is named', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/break-it/#guardrail-no-op-assertion');
    await page.getByRole('button', { name: 'Plant this bug' }).click();
    await expect(page.locator('.bi-verdict')).toContainText('Live:');
    expect((await audit(page)).violations).toEqual([]);
  });

  test('Given a 320px phone, When every bug is planted in turn, Then the page never scrolls sideways', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/break-it/');
    for (let i = 0; i < 35; i++) {
      await page.getByRole('button', { name: 'Plant this bug' }).click();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, page.url()).toBeLessThanOrEqual(1);
      const title = await page.locator('#bug-heading').textContent();
      await page.getByRole('button', { name: 'Next bug' }).click();
      await expect(page.locator('#bug-heading')).not.toHaveText(title ?? '');
    }
  });

  test('Given night mode, When the visitor switches to day mode and reloads, Then day mode stays and passes axe', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.goto('/break-it/');
    await page.getByRole('button', { name: 'Switch to day mode' }).click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'Plant this bug' }).click();
    await expect(page.locator('.bi-verdict')).toBeVisible();
    expect((await audit(page)).violations).toEqual([]);
  });

  test('Given the wall of bugs, When a red square is clicked, Then a bug that got through opens', async ({ page }) => {
    await page.goto('/break-it/');
    await expect(page.locator('.bi-wall a')).toHaveCount(35);
    await page.locator('.bi-wall a[data-outcome="missed"]').first().click();
    await expect(page.locator('#bug-heading')).toHaveText('A damaged care plan is replaced with a blank one');
  });
});
