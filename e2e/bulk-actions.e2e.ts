import { expect, test, type Page } from '@playwright/test';
import { blockExternalHosts, loginAs } from './helpers';

// The mock search server answers this query with three products (see mock-server.mjs)
const SEARCH_URL = '/search?q=bulk-e2e';
const CODES = ['1000000000016', '1000000000023', '1000000000030'];

/**
 * The same answer for searches the browser sends itself, e.g. when the preferences in
 * localStorage make its request differ from the one the server rendered.
 */
async function mockBrowserSearch(page: Page) {
	await page.route('http://localhost:4010/search', (route) =>
		route.fulfill({
			json: {
				hits: CODES.map((code) => ({ code, product_name: `Product ${code}` })),
				count: CODES.length,
				page: 1,
				page_count: 1,
				page_size: 24
			}
		})
	);
}

/** Answers the permissions request the root layout sends after login. */
async function mockPermissions(page: Page, moderator: boolean) {
	await page.route('**/api/v3/current-user/permissions', (route) =>
		route.fulfill({
			json: { status: 'success', user: { moderator: moderator ? 1 : 0, admin: 0 } }
		})
	);
}

/** Answers every v3 product PATCH and records what the app sent. */
async function recordPatches(page: Page) {
	const patches: { code: string; body: unknown }[] = [];
	await page.route('**/api/v3/product/*', async (route) => {
		const request = route.request();
		if (request.method() !== 'PATCH') return route.fallback();
		const code = new URL(request.url()).pathname.split('/').pop()!;
		patches.push({ code, body: request.postDataJSON() });
		await route.fulfill({ json: { status: 'success' } });
	});
	return patches;
}

/** The settings page loads the Prices API schema with credentials, which the mock server's CORS headers refuse. */
async function mockPricesSchema(page: Page) {
	await page.route('**/api/schema?format=json', (route) => route.fulfill({ json: {} }));
}

async function turnOnBulkActions(page: Page) {
	await mockPricesSchema(page);
	await mockBrowserSearch(page);
	await page.goto('/settings');
	const toggle = page.locator('#bulk-actions-toggle');
	await expect(toggle).not.toBeChecked();
	await toggle.check();
}

const productCheckbox = (page: Page, code: string) =>
	page.getByRole('checkbox', { name: new RegExp(`\\(${code}\\) for bulk actions`) });

test.describe('bulk actions', () => {
	// Without the service worker every page load is rendered by the server, which reads the
	// mock APIs directly; the browser would be refused by the mock's CORS headers.
	test.use({ serviceWorkers: 'block' });

	test('stay hidden from users who are not moderators', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, false);

		await mockPricesSchema(page);
		await mockBrowserSearch(page);
		await page.goto('/settings');
		await expect(page.locator('#moderator-mode-toggle, #bulk-actions-toggle')).toHaveCount(0);
		// The setting must not be reachable even if it was turned on earlier
		await page.evaluate(() => {
			const prefs = JSON.parse(localStorage.getItem('preferences') ?? '{}');
			localStorage.setItem('preferences', JSON.stringify({ ...prefs, bulkActions: true }));
		});

		await page.goto(SEARCH_URL);
		await expect(page.locator('product-card')).toHaveCount(3);
		await expect(page.getByRole('toolbar', { name: 'Bulk actions' })).toHaveCount(0);
		await expect(page.getByRole('checkbox', { name: /for bulk actions/ })).toHaveCount(0);
	});

	test('stay hidden from moderators until they turn them on', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);

		await page.goto(SEARCH_URL);
		await expect(page.locator('product-card')).toHaveCount(3);
		await expect(page.getByRole('toolbar', { name: 'Bulk actions' })).toHaveCount(0);
	});

	test('add categories to the selected products, one request each', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		const patches = await recordPatches(page);

		await turnOnBulkActions(page);
		await page.goto(SEARCH_URL);

		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await expect(toolbar).toContainText('No product selected');

		// Pick one product, then the whole page: the first one is not counted twice
		await productCheckbox(page, CODES[0]).check();
		await expect(toolbar).toContainText('1 product selected');
		await toolbar.getByRole('button', { name: 'Select this page' }).click();
		await expect(toolbar).toContainText('3 products selected');

		await toolbar.getByRole('button', { name: 'Add categories' }).click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Categories to add').fill('en:teas, Herbal teas\nen:teas');
		await dialog.getByRole('button', { name: 'Review changes' }).click();

		// Nothing is sent before the moderator confirms the preview
		await expect(dialog).toContainText('You are about to edit 3 products');
		for (const code of CODES) await expect(dialog).toContainText(code);
		expect(patches).toEqual([]);

		await dialog.getByRole('button', { name: 'Add to 3 products' }).click();
		await expect(dialog).toContainText('3 / 3 done: 3 succeeded, 0 failed', { timeout: 10_000 });

		expect(patches.map((patch) => patch.code)).toEqual(CODES);
		for (const patch of patches) {
			expect(patch.body).toMatchObject({
				tags_lc: 'en',
				product: { categories_tags_add: ['en:teas', 'Herbal teas'] }
			});
			// Additive edit only: no other product field is sent
			expect(Object.keys((patch.body as { product: object }).product)).toEqual([
				'categories_tags_add'
			]);
		}

		await dialog.getByRole('button', { name: 'Unselect updated products' }).click();
		await dialog.getByRole('button', { name: 'Close', exact: true }).click();
		await expect(toolbar).toContainText('No product selected');
	});

	test('keep going when one product fails, and report it', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		await page.route('**/api/v3/product/*', async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			const failing = route.request().url().endsWith(CODES[1]);
			await route.fulfill(
				failing
					? { status: 403, json: { status: 'failure', errors: [] } }
					: { json: { status: 'success' } }
			);
		});

		await turnOnBulkActions(page);
		await page.goto(SEARCH_URL);
		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await toolbar.getByRole('button', { name: 'Select this page' }).click();
		await toolbar.getByRole('button', { name: 'Add categories' }).click();

		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Categories to add').fill('en:teas');
		await dialog.getByRole('button', { name: 'Review changes' }).click();
		await dialog.getByRole('button', { name: 'Add to 3 products' }).click();

		await expect(dialog).toContainText('3 / 3 done: 2 succeeded, 1 failed', { timeout: 10_000 });
		await expect(dialog.getByRole('listitem').filter({ hasText: 'Failed:' })).toContainText(
			CODES[1]
		);
	});
});
