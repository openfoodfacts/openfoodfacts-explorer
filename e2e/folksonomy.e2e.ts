import { expect, test, type Page } from '@playwright/test';
import { blockExternalHosts, loginAs } from './helpers';

const PRODUCT_URL = '/products/3017620422003';

type Tag = { k: string; v: string; version: number };

/** Fakes the folksonomy service in memory. Like the real one, an update must send the next version. */
async function mockFolksonomy(page: Page, tags: Tag[]) {
	await page.route(/localhost:\d+\/(keys|values\/.*)$/, (route) => route.fulfill({ json: [] }));
	await page.route(/localhost:\d+\/product(\/.*)?$/, async (route) => {
		const request = route.request();
		const sent: Tag | null = request.postDataJSON();
		const index = tags.findIndex((tag) => tag.k === sent?.k);

		if (request.method() === 'GET') {
			return route.fulfill({ json: tags });
		} else if (request.method() === 'DELETE') {
			tags.length = 0;
		} else if (sent && request.method() === 'POST' && index === -1) {
			tags.push(sent);
		} else if (sent && request.method() === 'PUT' && sent.version === tags[index]?.version + 1) {
			tags[index] = sent;
		} else {
			return route.fulfill({ status: 422, json: { detail: 'Refused' } });
		}
		return route.fulfill({ json: 'ok' });
	});
}

test.describe('folksonomy tags', () => {
	test.beforeEach(async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
	});

	test('adds a tag, then deletes it', async ({ page }) => {
		const tags: Tag[] = [];
		await mockFolksonomy(page, tags);
		await page.goto(PRODUCT_URL);

		await page.getByPlaceholder('New key').fill('color');
		await page.getByPlaceholder('New value').fill('red');
		await page.getByRole('button', { name: 'Create', exact: true }).click();

		await expect(page.getByRole('link', { name: 'color', exact: true })).toBeVisible();
		await expect(page.getByPlaceholder('New key')).toHaveValue('');
		expect(tags).toMatchObject([{ k: 'color', v: 'red', version: 1 }]);

		await page.getByRole('button', { name: 'Delete', exact: true }).click();

		await expect(page.getByText('No tags found')).toBeVisible();
		expect(tags).toEqual([]);
	});

	test('edits the same tag twice', async ({ page }) => {
		const tags: Tag[] = [{ k: 'color', v: 'red', version: 1 }];
		await mockFolksonomy(page, tags);
		await page.goto(PRODUCT_URL);
		const value = page.getByRole('cell', { name: 'Value' }).getByRole('textbox');

		await value.fill('green');
		await value.blur();
		await expect.poll(() => tags[0]).toMatchObject({ v: 'green', version: 2 });

		await expect(value).toBeEditable();
		await value.fill('blue');
		await value.blur();
		await expect.poll(() => tags[0]).toMatchObject({ v: 'blue', version: 3 });
	});

	test('keeps what the user typed when a tag is refused', async ({ page }) => {
		await mockFolksonomy(page, [{ k: 'color', v: 'red', version: 1 }]);
		await page.goto(PRODUCT_URL);

		// The product already has this key, so the service refuses to create it again
		await page.getByPlaceholder('New key').fill('color');
		await page.getByPlaceholder('New value').fill('green');
		const refused = page.waitForResponse((response) => response.status() === 422);
		await page.getByRole('button', { name: 'Create', exact: true }).click();
		await refused;

		await expect(page.getByPlaceholder('New key')).toBeEditable();
		await expect(page.getByPlaceholder('New key')).toHaveValue('color');
		await expect(page.getByPlaceholder('New value')).toHaveValue('green');
	});
});
