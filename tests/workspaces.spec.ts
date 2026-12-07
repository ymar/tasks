import { test, expect, type Page } from '@playwright/test';

const uid = () => 'w' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
const row = (page: Page, title: string) => page.locator('[data-task]', { hasText: title });
const add = async (page: Page, title: string) => {
  await page.getByLabel('New task').fill(title);
  await page.keyboard.press('Enter');
};
const switchTo = async (page: Page, name: string) => {
  await page.getByLabel('Show workspace').selectOption({ label: name });
  await expect(page.getByLabel('Show workspace').locator('option:checked')).toHaveText(name);
};

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

test('switcher: @work files a task under Work, and each workspace shows only its own', async ({ page }) => {
  const id = uid();
  await page.goto('/?view=today');
  await add(page, `Board deck ${id} @work today`);
  await add(page, `Groceries ${id} today`);
  // Under All, each row says where it belongs.
  await expect(row(page, `Board deck ${id}`).locator('[data-workspace="work"]')).toBeVisible();
  await expect(row(page, `Groceries ${id}`).locator('[data-workspace="personal"]')).toBeVisible();
  await expect(row(page, `Board deck ${id}`)).not.toContainText('@work');

  await switchTo(page, 'Work');
  await expect(row(page, `Groceries ${id}`)).toHaveCount(0);
  await expect(row(page, `Board deck ${id}`)).toBeVisible();
  await expect(row(page, `Board deck ${id}`).locator('[data-workspace]')).toHaveCount(0);

  // New tasks land in the workspace being shown.
  await add(page, `Expense report ${id} today`);
  await switchTo(page, 'Personal');
  await expect(row(page, `Expense report ${id}`)).toHaveCount(0);
  await expect(row(page, `Groceries ${id}`)).toBeVisible();

  // The choice sticks across pages, and Ctrl+K can switch back.
  await page.goto('/week');
  await expect(page.getByLabel('Show workspace').locator('option:checked')).toHaveText('Personal');
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Command' }).fill('switch to all');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Show workspace').locator('option:checked')).toHaveText('All workspaces');
});

test('goals: a Work goal takes its tasks along, and moving it moves them', async ({ page }) => {
  const id = uid();
  await page.goto('/goals');
  await page.getByLabel('Workspace of the goal to add').selectOption({ label: 'Work' });
  await page.getByLabel('New yearly goal', { exact: false }).fill(`Launch ${id}`);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-goal]', { hasText: `Launch ${id}` })).toContainText('Work');

  await page.goto('/?view=today');
  await add(page, `Write brief ${id} #launch-${id} today`);
  await expect(row(page, `Write brief ${id}`).locator('[data-workspace="work"]')).toBeVisible();

  // Move the goal to Personal: the task follows.
  await row(page, `Write brief ${id}`).getByRole('link', { name: `Goal: Launch ${id}` }).click();
  await page.getByLabel('Goal workspace').selectOption({ label: 'Personal' });
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  await page.goto('/?view=today');
  await expect(row(page, `Write brief ${id}`).locator('[data-workspace="personal"]')).toBeVisible();
});

test('week board: capacity counts every workspace, even when showing one', async ({ page }) => {
  const id = uid();
  await page.goto('/week');
  const fri = page.getByRole('region', { name: 'Friday' });
  await fri.getByLabel('Add to Friday').fill(`Gym ${id} 1h`);
  await fri.getByLabel('Add to Friday').press('Enter');
  await expect(fri.locator('[data-task]', { hasText: `Gym ${id}` })).toBeVisible();

  await switchTo(page, 'Work');
  await expect(fri.locator('[data-task]', { hasText: `Gym ${id}` })).toHaveCount(0);
  await expect(fri).toContainText(/Includes \d.* in other workspaces/);
});
