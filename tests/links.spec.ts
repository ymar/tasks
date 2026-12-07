import { test, expect, type Page } from '@playwright/test';

const uid = () => 'l' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
const row = (page: Page, title: string) => page.locator('[data-task]', { hasText: title });

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

async function add(page: Page, title: string) {
  await page.goto('/?view=inbox');
  await page.getByLabel('New task').fill(title);
  await page.keyboard.press('Enter');
  await expect(row(page, title)).toBeVisible();
}

test('steps: add, tick, rename, show progress on the row, make one a task', async ({ page }) => {
  const id = uid();
  await add(page, `Move house ${id}`);
  await row(page, `Move house ${id}`).getByRole('link', { name: `Move house ${id}` }).click();

  for (const s of ['Book van', 'Pack books', 'Cancel internet']) {
    await page.getByLabel('New step').fill(`${s} ${id}`);
    await page.getByRole('button', { name: 'Add step' }).click();
    await expect(page.getByLabel(`Step: ${s} ${id}`, { exact: true })).toBeVisible();
  }
  await page.getByRole('checkbox', { name: `Step done: Book van ${id}` }).click();
  await expect(page.getByRole('checkbox', { name: `Reopen step: Book van ${id}` })).toBeVisible();
  await expect(page.locator('#steps-h')).toContainText('1 of 3 done');

  // Rename on blur.
  const step = page.getByLabel(`Step: Pack books ${id}`, { exact: true });
  await step.fill(`Pack all books ${id}`);
  await step.blur();
  await expect(page.getByLabel(`Step: Pack all books ${id}`, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(`Step: Pack all books ${id}`, { exact: true })).toBeVisible();

  // Promote a step: it becomes a task this one waits on.
  await page.locator('[data-step]', { has: page.getByLabel(`Step: Cancel internet ${id}`, { exact: true }) }).getByRole('button', { name: 'Make task' }).click();
  await expect(page.getByLabel(`Step: Cancel internet ${id}`, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Blocked by' })).toContainText(`Cancel internet ${id}`);

  await page.goto('/?view=inbox');
  const r = row(page, `Move house ${id}`);
  await expect(r.getByLabel('1 of 2 steps done')).toBeVisible();
  await expect(r.getByLabel('Blocked by 1 open task')).toBeVisible();
});

test('blocked by: link two tasks, no loops, unblocks when the blocker is done', async ({ page }) => {
  const id = uid();
  await add(page, `Get quote ${id}`);
  await add(page, `Sign contract ${id}`);
  await row(page, `Sign contract ${id}`).getByRole('link', { name: `Sign contract ${id}` }).click();

  await page.getByLabel('Task that blocks this one').selectOption({ label: `Get quote ${id}` });
  await page.getByRole('button', { name: 'Add blocker' }).click();
  await expect(page.getByRole('list', { name: 'Blocked by' })).toContainText(`Get quote ${id}`);
  await expect(page.locator('[data-blocked-note]')).toContainText(`Get quote ${id}`);

  // The blocker's page shows what it blocks, and does not offer the reverse link.
  await page.getByRole('list', { name: 'Blocked by' }).getByRole('link', { name: `Get quote ${id}` }).click();
  await expect(page.getByRole('list', { name: 'Blocks' })).toContainText(`Sign contract ${id}`);
  await expect(page.getByLabel('Task that blocks this one').locator('option', { hasText: `Sign contract ${id}` })).toHaveCount(0);

  await page.goto('/?view=inbox');
  await expect(row(page, `Sign contract ${id}`)).toHaveAttribute('data-blocked', 'true');
  await row(page, `Get quote ${id}`).getByRole('checkbox', { name: `Done: Get quote ${id}` }).click();
  await expect(row(page, `Get quote ${id}`)).toHaveCount(0);
  await expect(row(page, `Sign contract ${id}`)).toHaveAttribute('data-blocked', 'false');

  // Remove the link.
  await row(page, `Sign contract ${id}`).getByRole('link', { name: `Sign contract ${id}` }).click();
  await page.getByRole('button', { name: `Remove blocker: Get quote ${id}` }).click();
  await expect(page.getByRole('list', { name: 'Blocked by' })).toHaveCount(0);
});
