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
				page_size: 24,
				took: 1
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

		await mockBrowserSearch(page);
		const permissions = page.waitForResponse('**/api/v3/current-user/permissions');
		await page.goto(SEARCH_URL);
		await permissions;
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

	test('keep the toolbar above the products on the home page', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		await page.route(/^http:\/\/localhost:4010\/api\/v1\/(insights|questions)/, (route) =>
			route.fulfill({
				json: {
					status: 'found',
					count: CODES.length,
					insights: CODES.map((barcode) => ({ barcode })),
					questions: CODES.map((barcode) => ({ barcode }))
				}
			})
		);
		await page.route('http://localhost:4010/api/v2/search?*', (route) =>
			route.fulfill({
				json: { products: CODES.map((code) => ({ code, product_name: `Product ${code}` })) }
			})
		);

		await turnOnBulkActions(page);
		await page.goto('/');
		await expect(page.locator('product-card')).toHaveCount(3);
		const toolbar = (await page.getByRole('toolbar', { name: 'Bulk actions' }).boundingBox())!;
		const card = (await page.locator('product-card').first().boundingBox())!;
		expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(card.y);
		expect(Math.abs(toolbar.x - card.x)).toBeLessThan(2);
	});

	test('keep the selection within reach when a search finds nothing', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		await turnOnBulkActions(page);
		await page.route('http://localhost:4010/search', (route) =>
			(route.request().postData() ?? '').includes('no-such-product')
				? route.fulfill({
						json: { hits: [], count: 0, page: 1, page_count: 0, page_size: 24, took: 1 }
					})
				: route.fallback()
		);
		await page.goto(SEARCH_URL);
		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await productCheckbox(page, CODES[0]).check();

		// Search again through an in-app link: a page load would empty the selection
		await page.evaluate(() => {
			const link = document.createElement('a');
			link.href = `${location.pathname}?q=no-such-product`;
			document.body.append(link);
			link.click();
		});
		await expect(page.getByRole('heading', { name: 'No products found' })).toBeVisible();
		await expect(toolbar).toContainText('1 product selected');
		await toolbar.getByRole('button', { name: 'Clear selection' }).click();
		await expect(toolbar).toHaveCount(0);
	});

	test('forget the selection when they are turned off in another tab', async ({
		page,
		context
	}) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		await turnOnBulkActions(page);
		await page.goto(SEARCH_URL);
		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await productCheckbox(page, CODES[0]).check();
		await expect(toolbar).toContainText('1 product selected');

		const otherTab = await context.newPage();
		await loginAs(otherTab);
		await blockExternalHosts(otherTab);
		await mockPermissions(otherTab, true);
		await mockPricesSchema(otherTab);
		await otherTab.goto('/settings');
		await otherTab.locator('#bulk-actions-toggle').uncheck();
		await expect(toolbar).toHaveCount(0);
		await otherTab.locator('#bulk-actions-toggle').check();
		await expect(toolbar).toContainText('No product selected');
	});

	test('forget the selection when another account signs in, not when the token is refreshed', async ({
		page,
		context
	}) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		await turnOnBulkActions(page);
		await page.goto(SEARCH_URL);
		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await productCheckbox(page, CODES[0]).check();

		/** Saves new tokens from another tab, which this one receives as a storage event. */
		const otherTab = await context.newPage();
		await blockExternalHosts(otherTab);
		await otherTab.goto('/robots.txt');
		const saveTokens = (username: string) =>
			otherTab.evaluate((name) => {
				const tokens = JSON.parse(localStorage.getItem('userAuthTokens')!);
				const claims = btoa(
					JSON.stringify({ preferred_username: name, email: `${name}@example.com` })
				).replace(/=+$/, '');
				tokens.id_token = `${tokens.id_token.split('.')[0]}.${claims}.refreshed`;
				localStorage.setItem('userAuthTokens', JSON.stringify(tokens));
			}, username);
		/** The layout asks for the permissions again each time it receives tokens. */
		const permissionsAsked = () => page.waitForResponse('**/api/v3/current-user/permissions');

		await Promise.all([permissionsAsked(), saveTokens('e2e-tester')]);
		await expect(toolbar).toContainText('1 product selected');

		await Promise.all([permissionsAsked(), saveTokens('other-moderator')]);
		await expect(toolbar).toContainText('No product selected');
	});
});
