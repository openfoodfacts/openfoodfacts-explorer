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

	test('select products, copy their barcodes and clear the selection', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'Clipboard permissions are Chromium only');
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);

		await turnOnBulkActions(page);
		await page.goto(SEARCH_URL);
		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await expect(toolbar).toContainText('No product selected');

		await productCheckbox(page, CODES[0]).check();
		await productCheckbox(page, CODES[2]).check();
		await expect(toolbar).toContainText('2 products selected');
		await toolbar.getByRole('button', { name: 'Copy barcodes' }).click();
		await expect(toolbar).toContainText('Copied');
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
			`${CODES[0]}\n${CODES[2]}`
		);

		await toolbar.getByRole('button', { name: 'Select this page' }).click();
		await expect(toolbar).toContainText('3 products selected');
		await toolbar.getByRole('button', { name: 'Unselect this page' }).click();
		await expect(toolbar).toContainText('No product selected');

		await productCheckbox(page, CODES[1]).check();
		await toolbar.getByRole('button', { name: 'Clear selection' }).click();
		await expect(toolbar).toContainText('No product selected');
		await expect(productCheckbox(page, CODES[1])).not.toBeChecked();
	});
});
