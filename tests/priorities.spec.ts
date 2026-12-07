import { test, expect } from '@playwright/test';

const uid = () => 'p' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

test('weekly priorities: set on the week board, linked to a goal, seen on Today and in the review', async ({ page }) => {
  const id = uid();
  await page.goto('/goals');
  await page.getByLabel('New yearly goal', { exact: false }).fill(`Clients ${id}`);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: `Clients ${id}` })).toBeVisible();

  await page.goto('/week');
  const box = page.getByRole('region', { name: 'Priorities this week' });
  await box.getByLabel('New priority', { exact: true }).fill(`Send proposals ${id}`);
  await box.getByLabel('Goal for the new priority').selectOption({ label: `Clients ${id}` });
  await box.getByRole('button', { name: 'Add' }).click();
  const item = box.locator('[data-priority]', { hasText: `Send proposals ${id}` });
  await expect(item).toContainText('0/0 tasks');

  // A task under the goal on a day this week counts toward it.
  const wed = page.getByRole('region', { name: 'Wednesday' });
  await wed.getByLabel('Add to Wednesday').fill(`Draft proposal ${id} #clients-${id}`);
  await wed.getByLabel('Add to Wednesday').press('Enter');
  await expect(item).toContainText('0/1 tasks');

  await item.getByRole('checkbox').click();
  await expect(item).toHaveAttribute('data-done', 'true');

  await page.goto('/?view=today');
  await expect(page.getByRole('region', { name: 'Priorities this week' }).locator('[data-priority]', { hasText: `Send proposals ${id}` })).toHaveAttribute('data-done', 'true');

  await page.goto('/week');
  await page.getByRole('button', { name: 'Week options' }).click();
  await page.getByRole('menuitem', { name: 'Review this week' }).click();
  await expect(page.getByRole('region', { name: 'Priorities this week' }).locator('[data-priority]', { hasText: `Send proposals ${id}` })).toContainText('✓ done');
});

test('a week holds at most five priorities, and one can be removed', async ({ page }) => {
  const id = uid();
  // Use a week far ahead so other tests' priorities don't count.
  await page.goto('/week?start=2031-03-03');
  const box = page.getByRole('region', { name: 'Priorities this week' });
  for (let i = 1; i <= 5; i++) {
    await box.getByLabel('New priority', { exact: true }).fill(`P${i} ${id}`);
    await box.getByLabel('New priority', { exact: true }).press('Enter');
    await expect(box.locator('[data-priority]', { hasText: `P${i} ${id}` })).toBeVisible();
  }
  await expect(box.getByLabel('New priority', { exact: true })).toHaveCount(0);
  await expect(box).toContainText('drop one before adding another');
  await box.getByRole('button', { name: `Remove priority: P3 ${id}` }).click();
  await expect(box.locator('[data-priority]', { hasText: `P3 ${id}` })).toHaveCount(0);
  await expect(box.getByLabel('New priority', { exact: true })).toBeVisible();
});
