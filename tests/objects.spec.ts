import { test, expect, type Page } from '@playwright/test';

const uid = () => 'o' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
const row = (page: Page, title: string) => page.locator('[data-task]', { hasText: title });

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

/** Ctrl+Shift+N, again if the page wasn't hydrated yet the first time. */
async function openDialog(page: Page) {
  await expect(async () => {
    await page.keyboard.press('Control+Shift+N');
    await expect(page.getByRole('combobox', { name: 'Object type', exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
}

async function newObject(page: Page, type: string, name: string) {
  await openDialog(page);
  await page.getByRole('combobox', { name: 'Object type', exact: true }).fill(type);
  await page.keyboard.press('Enter');
  await page.getByLabel(`Name of the new ${type.toLowerCase()}`).fill(name);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel(`${type} name`)).toHaveValue(name);
}

test('Ctrl+Shift+N: pick a type, name it, fill properties, link people; backlinks show up', async ({ page }) => {
  const id = uid();
  await page.goto('/?view=today');
  await newObject(page, 'Meeting', `Kickoff ${id}`);
  await expect(page).toHaveURL(/\/o\//);
  await expect(page.getByTestId('object-type')).toHaveText('Meeting');

  await page.getByLabel('Date', { exact: true }).fill('2027-01-12');
  // Typing a name that doesn't exist offers to create it; it's made on save.
  const people = page.getByRole('combobox', { name: 'People' });
  await people.fill(`Julie ${id}`);
  await page.getByRole('option', { name: `Create Person “Julie ${id}”` }).click();
  await people.fill(`Sam ${id}`);
  await people.press('Enter');
  await expect(page.locator('[data-picker^="r:"] [data-chip]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue('2027-01-12');

  // Julie exists now, and her page says the meeting links to her.
  await page.getByRole('link', { name: `Julie ${id}` }).click();
  await expect(page.getByLabel('Person name')).toHaveValue(`Julie ${id}`);
  await expect(page.locator('[data-backlink]', { hasText: `Kickoff ${id}` })).toContainText('Meeting · People');

  // The type's table lists the meeting with its date and people.
  await page.goto('/types/meeting');
  const r = page.locator('tr', { hasText: `Kickoff ${id}` });
  await expect(r).toContainText('2027-01-12');
  await expect(r).toContainText(`Julie ${id}`);
});

test('inline /type/name/ in a quick-add task creates the object and links the task', async ({ page }) => {
  const id = uid();
  await page.goto('/?view=inbox');
  await page.getByLabel('New task').fill(`Prep /meeting/Standup ${id}/ agenda`);
  await page.keyboard.press('Enter');
  await expect(row(page, `Prep Standup ${id} agenda`)).toBeVisible();

  // The palette finds the new meeting by name.
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Command' }).fill(`Standup ${id}`);
  await page.getByRole('option', { name: `Standup ${id}` }).first().click();
  await expect(page.getByLabel('Meeting name')).toHaveValue(`Standup ${id}`);
  await expect(page.getByRole('list', { name: `Tasks for Standup ${id}` })).toContainText(`Prep Standup ${id} agenda`);

  // A task added on the object's page is linked to it too.
  await page.getByLabel(`New task for Standup ${id}`).fill(`Book room ${id}`);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('list', { name: `Tasks for Standup ${id}` })).toContainText(`Book room ${id}`);

  // The task page shows the link, and saving keeps it.
  await page.getByRole('link', { name: `Book room ${id}` }).click();
  await expect(page.locator('[data-picker="objects"] [data-chip]')).toHaveText([`🗓️Standup ${id}`]);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.goto('/types/meeting');
  await page.getByRole('link', { name: `Standup ${id}` }).click();
  await expect(page.getByRole('list', { name: `Tasks for Standup ${id}` })).toContainText(`Book room ${id}`);
});

test('custom type: add a type and a property, create from the sidebar, see it in the table', async ({ page }) => {
  const id = uid();
  const name = `Film${id}`;
  await page.goto('/types');
  await page.getByLabel('Icon').fill('🎬');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Plural').fill(`${name}s`);
  await page.getByRole('button', { name: 'Add type' }).click();
  // A new type opens on its settings page, to set up its properties first.
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${name} settings`);

  await page.getByLabel('New property').fill('Seen');
  await page.getByLabel('Kind').selectOption('Choice');
  await page.getByLabel('Choices').fill('Want to, Seen');
  await page.getByRole('button', { name: 'Add property' }).click();
  await expect(page.locator('[data-property="Seen"]')).toBeVisible();

  // The sidebar lists the type, with a + that opens the dialog on it.
  const item = page.getByRole('navigation', { name: 'Objects' }).getByRole('listitem').filter({ hasText: `${name}s` });
  await item.hover();
  await item.getByRole('button', { name: `New ${name.toLowerCase()}` }).click();
  await expect(page.getByTestId('new-object-type')).toContainText(name);
  await page.keyboard.type(`Arrival ${id}`);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel(`${name} name`)).toHaveValue(`Arrival ${id}`);
  await page.getByRole('combobox', { name: 'Seen' }).selectOption('Want to');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: `← ${name}s` }).click();
  await expect(page.locator('tr', { hasText: `Arrival ${id}` })).toContainText('Want to');
  // Properties live on the type's settings page, reachable from the type and from each object.
  await expect(page.locator('[data-property]')).toHaveCount(0);
  await page.getByRole('link', { name: `${name} settings` }).click();
  await expect(page.locator('[data-property="Seen"]')).toBeVisible();
  // A type with objects can't be deleted.
  await expect(page.getByRole('button', { name: 'Delete type' })).toBeDisabled();

});

test('a new type straight from Ctrl+Shift+N, and the sidebar links to New type', async ({ page }) => {
  const id = uid();
  await page.goto('/?view=today');
  await openDialog(page);
  await page.getByRole('combobox', { name: 'Object type', exact: true }).fill(`Recipe${id}`);
  await page.getByRole('option', { name: `Create type “Recipe${id}”` }).click();
  await expect(page.getByTestId('new-object-type')).toContainText(`Recipe${id}`);
  await page.getByLabel(`Name of the new recipe${id}`).fill(`Pancakes ${id}`);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel(`Recipe${id} name`)).toHaveValue(`Pancakes ${id}`);
  await expect(page.getByRole('navigation', { name: 'Objects' })).toContainText(`Recipe${id}s`);

  await page.getByRole('navigation', { name: 'Objects' }).getByRole('link', { name: 'New type' }).click();
  await expect(page).toHaveURL(/\/types#new-type$/);
  await expect(page.getByRole('button', { name: 'Add type' })).toBeVisible();
});
