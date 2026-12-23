import { test, expect, type Page } from '@playwright/test';
import { elapsed, mondaysIn, periodRange, periodsOfDay, shiftPeriod } from '../src/lib/period';
import { averageScore, formatScore, formatValue, needsCheckin, paceOf, parseNumber, progressOf, suggestScore, valueOn, type Measured } from '../src/lib/progress';
import { todayIn } from '../src/lib/format';

const uid = () => 'm' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
const goal = (g: Partial<Measured>): Measured => ({ period: '2027-Q1', metric_unit: '', metric_start: 0, metric_target: 10, metric_current: null, done_at: null, ...g });

test.describe('helpers', () => {
  test('period ranges', () => {
    expect(periodRange('2027-Q1')).toEqual({ from: '2027-01-01', to: '2027-03-31' });
    expect(periodRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodRange('2027')).toEqual({ from: '2027-01-01', to: '2027-12-31' });
    expect(shiftPeriod('2027-Q4', 1)).toBe('2028-Q1');
    expect(shiftPeriod('2027-01', -1)).toBe('2026-12');
    expect(elapsed('2027-Q1', '2026-12-31')).toBe(0);
    expect(elapsed('2027-01', '2027-01-31')).toBe(1);
    // 1 January 2027 is a Friday: its week belongs to December.
    expect(mondaysIn('2027-01')).toEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
    expect(mondaysIn('2027-02')[0]).toBe('2027-02-01');
  });

  test('numbers, Dutch and English', () => {
    const cases: [string, number | null][] = [
      ['1500', 1500], ['1.500', 1500], ['1,500', 1500], ['1.500,50', 1500.5], ['1,500.50', 1500.5], ['1.000.000', 1_000_000],
      ['0,7', 0.7], ['0.125', 0.125], ['2.5', 2.5], ['€ 12 000', 12_000], ['40%', 40], ['-3', -3], ['', null], ['five', null], ['1.2.3', null],
    ];
    for (const [raw, n] of cases) expect(parseNumber(raw), raw).toBe(n);
    expect(formatValue(1500, '€')).toBe('€1,500');
    expect(formatValue(40, '%')).toBe('40%');
    expect(formatValue(3, 'clients')).toBe('3 clients');
  });

  test('progress, pace and score', () => {
    expect(progressOf(goal({ metric_current: 4 }))).toBe(0.4);
    expect(progressOf(goal({ metric_current: 14 }))).toBe(1);
    expect(progressOf(goal({ metric_start: 90, metric_target: 80, metric_current: 85 }))).toBe(0.5);
    expect(progressOf(goal({ metric_target: null }))).toBeNull();
    expect(paceOf(goal({ metric_current: 1 }), '2026-12-21')).toBeNull();
    expect(paceOf(goal({ metric_current: 0 }), '2027-01-10')).toBe('on track');
    expect(paceOf(goal({ metric_current: 2 }), '2027-02-15')).toBe('behind');
    expect(paceOf(goal({ metric_current: 9 }), '2027-04-01')).toBe('not reached');
    expect(paceOf(goal({ metric_current: 10 }), '2027-02-01')).toBe('reached');
    expect(suggestScore(goal({ metric_target: 3, metric_current: 2 }))).toBe(0.67);
    expect(suggestScore(goal({ metric_target: null, done_at: '2027-02-01T00:00:00Z' }))).toBe(1);
    expect(averageScore([{ score: 0.4 }, { score: null }, { score: 1 }])).toBe(0.7);
    expect(averageScore([{ score: null }])).toBeNull();
    expect([1, 0.7, 0.67, 0].map(formatScore)).toEqual(['1.0', '0.7', '0.67', '0.0']);
  });

  test('check-ins over time', () => {
    const g = { ...goal({ metric_start: 2 }), id: 'g', closed_at: null, last_checkin: null as string | null };
    const c = [{ id: '1', goal_id: 'g', day: '2027-01-10', value: 4, note: '' }, { id: '2', goal_id: 'g', day: '2027-02-03', value: 6, note: '' }];
    expect([valueOn(g, c, '2026-12-31'), valueOn(g, c, '2027-01-31'), valueOn(g, c, '2027-02-28')]).toEqual([2, 4, 6]);
    expect(needsCheckin(g, '2027-01-10')).toBe(false);
    expect(needsCheckin(g, '2027-01-15')).toBe(true);
    expect(needsCheckin({ ...g, last_checkin: '2027-01-10' }, '2027-01-15')).toBe(false);
    expect(needsCheckin({ ...g, last_checkin: '2026-12-20' }, '2026-12-31')).toBe(false);
  });
});

test.describe('in the app', () => {
  const now = periodsOfDay(todayIn('Europe/Amsterdam'));
  const next = shiftPeriod(now.quarter, 1);

  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (e) => { throw e; });
  });

  async function yearGoal(page: Page, name: string) {
    await page.goto(`/goals?year=${now.year}`);
    await page.getByLabel('New yearly goal', { exact: false }).fill(name);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name })).toBeVisible();
  }
  async function quarterGoal(page: Page, year: string, name: string, target?: [string, string]) {
    await page.goto(`/plan/${now.quarter}?score=1`);
    const card = page.getByRole('region', { name: year });
    const field = card.getByLabel(`New goal under ${year}`);
    if (!(await field.isVisible())) await card.getByText('Add a goal for').click();
    await field.fill(name);
    if (target) {
      await card.getByLabel('Target value').fill(target[0]);
      await card.getByLabel('Unit').fill(target[1]);
    }
    await field.press('Enter');
    const row = page.getByRole('listitem', { name });
    await expect(row).toBeVisible();
    return row;
  }

  test('set a target, check in, see it in the reviews, score it and carry it on', async ({ page }) => {
    const id = uid();
    await yearGoal(page, `Grow ${id}`);
    const row = await quarterGoal(page, `Grow ${id}`, `Clients ${id}`, ['5', 'clients']);
    await expect(row).toContainText('0 / 5 clients');

    await row.getByLabel(`New value for Clients ${id}`).fill('2');
    await row.getByLabel(`Note on Clients ${id}`).fill('Signed two');
    await row.getByRole('button', { name: 'Update' }).click();
    await expect(row).toContainText('2 / 5 clients');
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');

    // Not a number: a message, and nothing changes.
    await row.getByLabel(`New value for Clients ${id}`).fill('two');
    await row.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('Give the new value as a number.')).toBeVisible();

    // The goal's page has the history; a wrong check-in can go. An open task goes along later.
    await page.getByRole('link', { name: `Clients ${id}` }).click();
    await page.waitForURL('**/goals/*');
    await page.getByLabel(`New value for Clients ${id}`).fill('40');
    await page.getByRole('button', { name: 'Update' }).click();
    await page.getByRole('button', { name: /Remove check-in .* 40 clients/ }).click();
    await expect(page.getByRole('list', { name: 'Check-ins' }).getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('list', { name: 'Check-ins' })).toContainText('Signed two');
    await page.getByLabel('New task for this goal').fill(`Call lead ${id}`);
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-task]', { hasText: `Call lead ${id}` })).toBeVisible();

    await page.goto(`/review?start=${todayIn('Europe/Amsterdam')}`);
    await expect(page.getByRole('region', { name: 'Goal numbers' }).getByRole('listitem').filter({ hasText: `Clients ${id}` })).toContainText('0 → 2 clients');
    await page.goto(`/plan/${now.month}`);
    await expect(page.getByRole('region', { name: 'Quarterly goals' }).getByRole('listitem').filter({ hasText: `Clients ${id}` })).toContainText('0 → 2 clients');

    await page.goto(`/plan/${now.quarter}?score=1`);
    await expect(row.getByLabel(`Score for Clients ${id}`)).toHaveValue('0.4');
    await row.getByLabel(`Score for Clients ${id}`).fill('0,5');
    await row.getByRole('button', { name: 'Close and carry' }).click();
    await expect(row).toContainText('scored 0.5');
    await expect(row).toContainText('0 open');

    // Next quarter it starts at 2, with the open task.
    await page.goto(`/plan/${next}`);
    await expect(row).toContainText('2 / 5 clients');
    await expect(row).toContainText('from 2 clients');
    await expect(row).toContainText('1 open');

    await page.goto(`/goals?year=${now.year}`);
    await expect(page.getByRole('region', { name: `Grow ${id}` }).locator('[data-level="year"]')).toContainText('scored 0.5');

    // Reopen: the score goes, and it can't be carried twice.
    await page.goto(`/plan/${now.quarter}?score=1`);
    await row.getByRole('button', { name: `Reopen Clients ${id}` }).click();
    await expect(row.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Close and carry' })).toHaveCount(0);
  });

  test('without a target a goal is done or not done; milestones close with it', async ({ page }) => {
    const id = uid();
    await yearGoal(page, `Ship ${id}`);
    const row = await quarterGoal(page, `Ship ${id}`, `Launch ${id}`);
    await row.getByRole('link', { name: `Launch ${id}` }).click();
    await page.getByLabel('New milestone').fill(`Beta ${id}`);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'Milestones' }).getByRole('link', { name: `Beta ${id}` })).toBeVisible();

    await page.goto(`/plan/${now.quarter}?score=1`);
    await expect(row.getByLabel(`Score for Launch ${id}`)).toHaveValue('0.0');
    await row.getByRole('checkbox', { name: `Done: Launch ${id}` }).click();
    await expect(row.getByLabel(`Score for Launch ${id}`)).toHaveValue('1.0');
    await row.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(row).toContainText('scored 1.0');
    await expect(row).toContainText('not reached');
  });

  test('a target that is no number, or equal to the start, is refused', async ({ page }) => {
    const id = uid();
    await yearGoal(page, `Save ${id}`);
    const row = await quarterGoal(page, `Save ${id}`, `Buffer ${id}`, ['10.000', '€']);
    await expect(row).toContainText('0 / €10,000');
    await row.getByRole('link', { name: `Buffer ${id}` }).click();
    await page.waitForURL('**/goals/*');
    await page.getByLabel('Start value').fill('10000');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Give the target as a number, different from the start.')).toBeVisible();
    await page.getByLabel('Start value').fill('2500');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Progress' })).toContainText('from €2,500');
  });

  test('a month keeps its notes', async ({ page }) => {
    await page.goto(`/plan/${now.month}`);
    await page.getByLabel('What to change next month').fill('Fewer meetings');
    await page.getByLabel(/as reviewed/).check();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Monthly check · reviewed')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('What to change next month')).toHaveValue('Fewer meetings');
  });

  test('Claude sees the numbers through list_goals', async ({ page, request }) => {
    const id = uid();
    await yearGoal(page, `Read ${id}`);
    await quarterGoal(page, `Read ${id}`, `Books ${id}`, ['6', 'books']);
    const res = await request.post('/mcp', {
      headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_goals', arguments: {} } },
    });
    const goals = JSON.parse((await res.json()).result.content[0].text) as { name: string; metric?: object }[];
    expect(goals.find((g) => g.name === `Books ${id}`)?.metric).toMatchObject({ unit: 'books', start: 0, target: 6, current: 0, last_updated: null });
  });
});
