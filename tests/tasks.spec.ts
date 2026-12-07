import { test, expect, type Page } from '@playwright/test';

const uid = () => 'q' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');

async function add(page: Page, title: string) {
  await page.getByLabel('New task').fill(title);
  await page.keyboard.press('Enter');
}
const row = (page: Page, title: string) => page.locator('[data-task]', { hasText: title });
const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: new RegExp(`^${name}`) }).click();

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/');
});

test('a task with no date lands in the Inbox, one with "today" in Today', async ({ page }) => {
  const id = uid();
  await add(page, `Undated ${id}`);
  await add(page, `Dated ${id} today`);
  await expect(row(page, `Dated ${id}`)).toBeVisible();
  await expect(row(page, `Undated ${id}`)).toHaveCount(0);
  await view(page, 'Inbox');
  await expect(row(page, `Undated ${id}`)).toBeVisible();
});

test('title syntax sets priority, time and estimate', async ({ page }) => {
  const id = uid();
  await add(page, `Call ${id} !! today 2pm 30m`);
  const r = row(page, `Call ${id}`);
  await expect(r).toContainText('!!');
  await expect(r).toContainText('14:00');
  await expect(r).toContainText('30m');
  await expect(r.getByRole('link')).toHaveText(new RegExp(`^!!Call ${id}$`));
});

test('ticking moves a task to Done, and it can be reopened', async ({ page }) => {
  const id = uid();
  await add(page, `Tick ${id} today`);
  await row(page, `Tick ${id}`).getByRole('checkbox').click();
  await expect(row(page, `Tick ${id}`)).toHaveCount(0);
  await view(page, 'Done');
  await expect(row(page, `Tick ${id}`)).toHaveAttribute('data-done', 'true');
  await row(page, `Tick ${id}`).getByRole('checkbox').click();
  await expect(row(page, `Tick ${id}`)).toHaveCount(0);
  await view(page, 'Today');
  await expect(row(page, `Tick ${id}`)).toBeVisible();
});

test('move to tomorrow shows under Scheduled, someday returns it to the Inbox', async ({ page }) => {
  const id = uid();
  await add(page, `Later ${id} today`);
  await row(page, `Later ${id}`).getByLabel(`Move: Later ${id}`).click();
  await page.getByRole('menuitem', { name: 'Tomorrow' }).click();
  await expect(row(page, `Later ${id}`)).toHaveCount(0);
  await view(page, 'Scheduled');
  await expect(row(page, `Later ${id}`)).toBeVisible();
  await row(page, `Later ${id}`).getByLabel(`Move: Later ${id}`).click();
  await page.getByRole('menuitem', { name: /Someday/ }).click();
  await view(page, 'Inbox');
  await expect(row(page, `Later ${id}`)).toBeVisible();
});

test('edit a task, then delete it', async ({ page }) => {
  const id = uid();
  await add(page, `Edit ${id}`);
  await view(page, 'Inbox');
  await row(page, `Edit ${id}`).getByRole('link', { name: `Edit ${id}` }).click();
  await page.getByLabel('Title').fill(`Edited ${id}`);
  await page.getByLabel('Notes').fill('some notes');
  await page.getByLabel('Estimate').fill('1h30');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/$/);
  await view(page, 'Inbox');
  await expect(row(page, `Edited ${id}`)).toContainText('1h30');
  await row(page, `Edited ${id}`).getByRole('link', { name: `Edited ${id}` }).click();
  await expect(page.getByLabel('Notes')).toHaveValue('some notes');
  await page.getByRole('button', { name: 'Delete task' }).click();
  await view(page, 'Inbox');
  await expect(row(page, `Edited ${id}`)).toHaveCount(0);
});

test('works at phone width without sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await add(page, `Narrow ${uid()} today with a rather long title that should truncate nicely`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('"every day" makes a task repeat: ticking moves it on instead of finishing it', async ({ page }) => {
  const id = uid();
  await add(page, `Stretch ${id} every day`);
  const r = row(page, `Stretch ${id}`);
  await expect(r).toBeVisible();
  await expect(r.getByLabel('Repeats Daily')).toBeVisible();
  await r.getByRole('checkbox').click();
  await expect(row(page, `Stretch ${id}`)).toHaveCount(0); // gone from Today
  await view(page, 'Next 7 days');
  await expect(row(page, `Stretch ${id}`)).toBeVisible(); // tomorrow
  await view(page, 'Done');
  await expect(row(page, `Stretch ${id}`)).toHaveCount(0); // never finished
});

test('a task dated tomorrow shows in Next 7 days, and Repeat can be set on the edit page', async ({ page }) => {
  const id = uid();
  await add(page, `Plan ${id} tomorrow`);
  await view(page, 'Next 7 days');
  await expect(row(page, `Plan ${id}`)).toBeVisible();
  await row(page, `Plan ${id}`).getByRole('link', { name: new RegExp(`Plan ${id}`) }).click();
  await page.getByLabel('Repeat', { exact: true }).selectOption('Weekly');
  await page.getByRole('button', { name: 'Save' }).click();
  await view(page, 'Next 7 days');
  await expect(row(page, `Plan ${id}`).getByLabel('Repeats Weekly')).toBeVisible();
});

test('Next 7 days is a board: seven day columns, add to a day, drag to another', async ({ page }) => {
  const id = uid();
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto('/?view=week');
  const cols = page.locator('section[data-day]');
  await expect(cols).toHaveCount(7);
  const first = cols.nth(0);
  const field = first.getByLabel(/^Add to /);
  await field.fill(`Board ${id} 1h`);
  await field.press('Enter');
  await expect(first.locator('[data-task]', { hasText: `Board ${id}` })).toBeVisible();
  await expect(first.locator('header')).toContainText('1h');

  const third = cols.nth(2);
  await first.locator('[data-task]', { hasText: `Board ${id}` }).dragTo(third);
  await expect(third.locator('[data-task]', { hasText: `Board ${id}` })).toBeVisible();
  await expect(first.locator('[data-task]', { hasText: `Board ${id}` })).toHaveCount(0);
});
