import { test, expect } from '@playwright/test';

test.describe('theme', () => {
  test('follows the OS by default and keeps an explicit choice', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/\b(light|dark)\b/);
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const darkBg = await bg();

    await page.getByRole('button', { name: /^Theme:/ }).click();
    await page.getByRole('menuitemradio', { name: 'Light' }).click();
    await expect(html).toHaveClass(/\blight\b/);
    expect(await bg()).not.toBe(darkBg);

    await page.reload();
    await expect(html).toHaveClass(/\blight\b/);

    await page.getByRole('button', { name: /^Theme:/ }).click();
    await page.getByRole('menuitemradio', { name: 'System' }).click();
    await expect(html).not.toHaveClass(/\b(light|dark)\b/);
    expect(await bg()).toBe(darkBg);
  });

  test('dropdown options are readable in dark mode', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const style = await page.locator('#workspace option').first().evaluate((o) => {
      const s = getComputedStyle(o);
      return { color: s.color, bg: s.backgroundColor, scheme: getComputedStyle(document.documentElement).colorScheme };
    });
    expect(style.color).not.toBe(style.bg);
    expect(style.bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(style.scheme).toContain('dark');
  });
});
