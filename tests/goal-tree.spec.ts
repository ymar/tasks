import { test, expect, type Page } from '@playwright/test';
import { childPeriods, contains, levelOf, periodLabel, periodsOfDay, planningYear } from '../src/lib/period';
import { ancestors, rollup, subtree, treeOrder } from '../src/lib/rollup';

const uid = () => 'g' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
const row = (page: Page, title: string) => page.locator('[data-task]', { hasText: title });

test.describe('period and rollup helpers', () => {
  test('periods', () => {
    expect(levelOf('2027')).toBe('year');
    expect(levelOf('2027-Q3')).toBe('quarter');
    expect(levelOf('2027-11')).toBe('month');
    expect(levelOf('2027-13')).toBeNull();
    expect(childPeriods('2027')).toEqual(['2027-Q1', '2027-Q2', '2027-Q3', '2027-Q4']);
    expect(childPeriods('2027-Q2')).toEqual(['2027-04', '2027-05', '2027-06']);
    expect(contains('2027', '2027-08')).toBe(true);
    expect(contains('2027-Q1', '2027-04')).toBe(false);
    expect(periodsOfDay('2027-05-14')).toEqual({ year: '2027', quarter: '2027-Q2', month: '2027-05' });
    expect(periodLabel('2027-03')).toBe('March 2027');
    expect(planningYear('2026-12-07')).toBe('2027');
    expect(planningYear('2027-06-01')).toBe('2027');
  });

  test('rollup adds finished work to every ancestor', () => {
    const goals = [
      { id: 'y', parent_id: null },
      { id: 'q', parent_id: 'y' },
      { id: 'm', parent_id: 'q' },
      { id: 'other', parent_id: null },
    ];
    const r = rollup(goals, [
      { goal_id: 'm', estimate: 60 },
      { goal_id: 'q', estimate: 30 },
      { goal_id: 'y', estimate: null },
      { goal_id: null, estimate: 15 },
    ]);
    expect(r.get('y')).toEqual({ own: { count: 1, minutes: 0 }, total: { count: 3, minutes: 90 } });
    expect(r.get('q')?.total).toEqual({ count: 2, minutes: 90 });
    expect(r.get('m')?.own).toEqual({ count: 1, minutes: 60 });
    expect(r.has('other')).toBe(false);
    expect([...subtree('q', goals)].sort()).toEqual(['m', 'q']);
    expect(ancestors('m', new Map(goals.map((g) => [g.id, g]))).map((g) => g.id)).toEqual(['q', 'y']);
    expect(treeOrder(goals).map((x) => `${x.goal.id}:${x.depth}`)).toEqual(['y:0', 'q:1', 'm:2', 'other:0']);
  });

  test('a loop in the data does not hang', () => {
    const goals = [{ id: 'a', parent_id: 'b' }, { id: 'b', parent_id: 'a' }];
    expect(ancestors('a', new Map(goals.map((g) => [g.id, g]))).map((g) => g.id)).toEqual(['b']);
    expect(rollup(goals, [{ goal_id: 'a', estimate: 10 }]).get('b')?.total.minutes).toBe(10);
  });
});

test.describe('goal tree in the app', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (e) => { throw e; });
  });

  test('year > quarter > milestone, with tasks rolling up', async ({ page }) => {
    const id = uid();
    await page.goto('/goals');
    await page.getByLabel('New yearly goal', { exact: false }).fill(`Grow ${id}`);
    await page.keyboard.press('Enter');
    const card = page.getByRole('region', { name: `Grow ${id}` });
    await expect(card).toBeVisible();

    await card.getByText('Add a quarterly goal').click();
    await card.getByLabel(`Quarter for a new goal under Grow ${id}`).selectOption({ label: 'Q2' });
    await card.getByLabel(`New quarterly goal under Grow ${id}`).fill(`Two clients ${id}`);
    await card.getByLabel(`New quarterly goal under Grow ${id}`).press('Enter');
    await expect(card.locator('[data-level="quarter"]', { hasText: `Two clients ${id}` })).toContainText('Q2');

    // The quarterly goal's page: breadcrumb up, milestones down.
    await card.getByRole('link', { name: `Two clients ${id}` }).click();
    await expect(page.getByTestId('goal-kind')).toHaveText(/^Quarterly goal · Q2 \d{4}$/);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: `Grow ${id}` })).toBeVisible();
    await page.getByLabel('Month').selectOption({ index: 1 });
    await page.getByLabel('New milestone').fill(`Proposal out ${id}`);
    await page.keyboard.press('Enter');
    await page.getByRole('region', { name: 'Milestones' }).getByRole('link', { name: `Proposal out ${id}` }).click();
    await expect(page.getByTestId('goal-kind')).toHaveText(/^Milestone · May \d{4}$/);

    await page.getByLabel('New task for this goal').fill(`Send proposal ${id} 1h`);
    await page.keyboard.press('Enter');
    await expect(row(page, `Send proposal ${id}`)).toBeVisible();

    // The yearly goal shows it too, with the milestone named on the row.
    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: `Grow ${id}` }).click();
    await expect(page.getByTestId('goal-kind')).toHaveText(/^Yearly goal/);
    await expect(row(page, `Send proposal ${id}`).getByRole('link', { name: `Goal: Proposal out ${id}` })).toHaveAttribute('title', `Goal: Grow ${id} › Two clients ${id} › Proposal out ${id}`);
  });

  test('a goal can only go under a goal one level up that holds its period', async ({ page }) => {
    const id = uid();
    await page.goto('/goals');
    await page.getByLabel('New yearly goal', { exact: false }).fill(`Health ${id}`);
    await page.keyboard.press('Enter');
    await page.getByLabel('New yearly goal', { exact: false }).fill(`Run ${id}`);
    await page.keyboard.press('Enter');
    await page.getByRole('region', { name: `Run ${id}` }).getByRole('link', { name: `Run ${id}` }).click();
    // A yearly goal can't go under another yearly goal.
    await page.getByLabel('Under', { exact: true }).selectOption({ label: `Health ${id}` });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('It can’t go under that goal')).toBeVisible();
    // As a Q3 goal it can.
    const year = (await page.getByTestId('goal-kind').textContent())!.match(/\d{4}/)![0];
    await page.getByLabel('When', { exact: true }).selectOption(`${year}-Q3`);
    await page.getByLabel('Under', { exact: true }).selectOption({ label: `Health ${id}` });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByTestId('goal-kind')).toHaveText(`Quarterly goal · Q3 ${year}`);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: `Health ${id}` })).toBeVisible();
  });

  test('review rolls finished work up to the yearly goal', async ({ page }) => {
    const id = uid();
    const now = new Date();
    await page.goto(`/goals?year=${now.getUTCFullYear()}`);
    await page.getByLabel('New yearly goal', { exact: false }).fill(`Ship ${id}`);
    await page.keyboard.press('Enter');
    const card = page.getByRole('region', { name: `Ship ${id}` });
    await card.getByText('Add a quarterly goal').click();
    await card.getByLabel(`New quarterly goal under Ship ${id}`).fill(`Beta ${id}`);
    await card.getByLabel(`New quarterly goal under Ship ${id}`).press('Enter');
    await card.getByRole('link', { name: `Beta ${id}` }).click();
    await page.getByLabel('New task for this goal').fill(`Fix login ${id} today 45m`);
    await page.keyboard.press('Enter');
    await row(page, `Fix login ${id}`).getByRole('checkbox').click();
    await expect(row(page, `Fix login ${id}`)).toHaveAttribute('data-done', 'true');

    await page.goto('/week');
    await page.getByRole('button', { name: 'Week options' }).click();
    await page.getByRole('menuitem', { name: 'Review this week' }).click();
    const time = page.getByRole('region', { name: 'Where the time went' });
    const top = time.locator('li', { hasText: `Ship ${id}` });
    await expect(top).toContainText('45m');
    await expect(top.locator('[data-sub-goal]', { hasText: `Beta ${id}` })).toContainText('45m');
  });
});
