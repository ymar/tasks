import { test, expect, type Page } from '@playwright/test';

const uid = () => 'q' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
const row = (page: Page, title: string) => page.locator('[data-task]', { hasText: title });
const plan = (page: Page, name: string) => page.getByRole('navigation', { name: 'Plan' }).getByRole('link', { name }).click();

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

test('goals: create one, link a task with #tag, see it on the goal page and in the sidebar', async ({ page }) => {
  const id = uid();
  await page.goto('/goals');
  await page.getByLabel('New yearly goal', { exact: false }).fill(`Hiring ${id}`);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-goal]', { hasText: `Hiring ${id}` })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Goals' }).getByRole('link', { name: `Hiring ${id}` })).toBeVisible();

  await page.goto('/');
  await page.getByLabel('New task').fill(`Call recruiter ${id} #hiring-${id} today 30m`);
  await page.keyboard.press('Enter');
  const r = row(page, `Call recruiter ${id}`);
  await expect(r.getByRole('link', { name: `Goal: Hiring ${id}` })).toBeVisible();
  await r.getByRole('link', { name: `Goal: Hiring ${id}` }).click();
  await expect(page.getByLabel('Goal name')).toHaveValue(`Hiring ${id}`);
  await expect(row(page, `Call recruiter ${id}`)).toBeVisible();

  // Adding from the goal page links the task too.
  await page.getByLabel('New task for this goal').fill(`Write job post ${id}`);
  await page.keyboard.press('Enter');
  await expect(row(page, `Write job post ${id}`)).toBeVisible();
});

test('week planner: add to a day, set the intention, capacity adds up', async ({ page }) => {
  const id = uid();
  await page.goto('/');
  await plan(page, 'Week');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Week of \d+ \w+$/);
  await expect(page.getByText(/^Week \d+ · /)).toBeVisible();
  await page.getByLabel('Intention for this week').fill(`Ship it ${id}`);
  await page.getByLabel('Intention for this week').press('Enter');
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(page.getByLabel('Intention for this week')).toHaveValue(`Ship it ${id}`);

  const wed = page.getByRole('region', { name: 'Wednesday' });
  await wed.getByLabel('Add to Wednesday').fill(`Deep work ${id} 2h`);
  await wed.getByLabel('Add to Wednesday').press('Enter');
  await expect(wed.locator('[data-task]', { hasText: `Deep work ${id}` })).toBeVisible();
  await expect(wed.locator('header')).toContainText('2h');

  // Move it to Thursday from the menu.
  await wed.getByLabel(`Move: Deep work ${id}`).click();
  await page.getByRole('menuitem', { name: 'Thursday' }).click();
  await expect(page.getByRole('region', { name: 'Thursday' }).locator('[data-task]', { hasText: `Deep work ${id}` })).toBeVisible();
});

test('week board: drag a task to another day, and to Notes to take its date off', async ({ page }) => {
  const id = uid();
  // Tall enough that every card is on screen: a drag can't scroll the page.
  await page.setViewportSize({ width: 1280, height: 1200 });
  await page.goto('/week');
  const mon = page.getByRole('region', { name: 'Monday' });
  await mon.getByLabel('Add to Monday').fill(`Drag me ${id}`);
  await mon.getByLabel('Add to Monday').press('Enter');
  const item = mon.locator('[data-task]', { hasText: `Drag me ${id}` });
  await expect(item).toHaveAttribute('draggable', 'true');

  const fri = page.getByRole('region', { name: 'Friday' });
  await item.dragTo(fri);
  await expect(fri.locator('[data-task]', { hasText: `Drag me ${id}` })).toBeVisible();
  await expect(mon.locator('[data-task]', { hasText: `Drag me ${id}` })).toHaveCount(0);

  const notes = page.getByRole('region', { name: 'Notes' });
  await expect(fri.locator('[data-task]', { hasText: `Drag me ${id}` })).toHaveAttribute('draggable', 'true');
  await fri.locator('[data-task]', { hasText: `Drag me ${id}` }).dragTo(notes);
  await expect(notes.locator('[data-task]', { hasText: `Drag me ${id}` })).toBeVisible();
  await page.goto('/?view=inbox');
  await expect(row(page, `Drag me ${id}`)).toBeVisible();
});

test('week board: clicking empty space in a day starts adding to it', async ({ page }) => {
  await page.goto('/week');
  const tue = page.getByRole('region', { name: 'Tuesday' });
  await tue.click({ position: { x: 8, y: 8 } });
  await expect(tue.getByLabel('Add to Tuesday')).toBeFocused();
});

test('wrap up today moves what is left to the next weekday and counts a carry', async ({ page }) => {
  const id = uid();
  await page.goto('/');
  await page.getByLabel('New task').fill(`Leftover ${id} today`);
  await page.keyboard.press('Enter');
  await expect(row(page, `Leftover ${id}`)).toBeVisible();
  await page.getByRole('button', { name: 'Wrap up today' }).click();
  await expect(page.getByText(/moved to the next weekday/)).toBeVisible();
  await expect(row(page, `Leftover ${id}`)).toHaveCount(0);
  await page.goto(`/search?q=${encodeURIComponent(`Leftover ${id}`)}`);
  await expect(row(page, `Leftover ${id}`).getByLabel('Pushed on 1 times')).toBeVisible();
});

test('review, archive and search pages render', async ({ page }) => {
  const id = uid();
  await page.goto('/');
  await page.getByLabel('New task').fill(`Findable ${id} today`);
  await page.keyboard.press('Enter');
  await row(page, `Findable ${id}`).getByRole('checkbox').click();

  await page.goto('/');
  await plan(page, 'Review');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Review · Week \d+$/);
  await page.getByLabel('What went well, what to change').fill('More focus time');
  await page.getByLabel('Mark this week as reviewed').check();
  await page.getByRole('button', { name: 'Save review' }).click();
  await expect(page.getByText(/· reviewed/)).toBeVisible();

  await plan(page, 'Archive');
  await expect(page.getByText('reviewed', { exact: false }).first()).toBeVisible();

  await plan(page, 'Search');
  await page.getByLabel('Search tasks').fill(`Findable ${id}`);
  await page.getByLabel('Status').selectOption('done');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(row(page, `Findable ${id}`)).toHaveAttribute('data-done', 'true');
});

test('command palette jumps and adds', async ({ page }) => {
  const id = uid();
  await page.goto('/');
  await page.getByRole('button', { name: /Jump or add/ }).click();
  const box = page.getByRole('combobox', { name: 'Command' });
  await expect(box).toBeFocused();
  await box.fill('goals');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/goals$/);

  await page.keyboard.press('Control+k');
  await expect(box).toBeFocused();
  await box.fill(`Palette task ${id}`);
  await page.getByRole('option', { name: /^Add/ }).click();
  await page.goto('/?view=inbox');
  await expect(row(page, `Palette task ${id}`)).toBeVisible();
});
