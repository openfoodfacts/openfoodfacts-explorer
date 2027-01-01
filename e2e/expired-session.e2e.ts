import { expect, test, type Page } from '@playwright/test';
import {
	blockExternalHosts,
	loadFixture,
	loginAs,
	loginWithExpiredToken,
	storedTokens
} from './helpers';

const BARCODE = '3017620422003';
const product = loadFixture('product-rich').product;
const PRODUCT_URL = new RegExp(`/products/${BARCODE}$`);
// Saving sends the product to SAVE_ENDPOINT, then its packaging as a PATCH to PACKAGING_ENDPOINT
const SAVE_ENDPOINT = '**/cgi/product_jqm2.pl';
const PACKAGING_ENDPOINT = `**/api/v3/product/${BARCODE}`;

/** Counts the requests the page sends to an endpoint. */
function countRequests(page: Page, method: string, path: string) {
	const counter = { count: 0 };
	page.on('request', (request) => {
		if (request.method() === method && new URL(request.url()).pathname.endsWith(path)) {
			counter.count++;
		}
	});
	return counter;
}

test.describe('expired session', () => {
	test.beforeEach(async ({ page }) => {
		await blockExternalHosts(page);
	});

	test('shows a public page, also after a reload, when the refresh is rejected', async ({
		page
	}) => {
		const refreshes = countRequests(page, 'POST', '/openid-connect/token');
		const heading = page.getByRole('heading', { name: product.product_name, level: 1 });
		await loginWithExpiredToken(page, 'rejected');

		await page.goto(`/products/${BARCODE}`);
		// The server renders the page without a session: wait until the browser has tried to refresh
		await expect.poll(() => storedTokens(page)).toBeNull();
		await page.waitForLoadState('networkidle');
		await expect(heading).toBeVisible();
		expect(refreshes.count).toBe(1);

		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(heading).toBeVisible();
		expect(await storedTokens(page)).toBeNull();
		expect(refreshes.count).toBe(1);
	});

	test('stays logged in when the refresh succeeds', async ({ page }) => {
		// Logged-in visitors also load the folksonomy tags, which the mock server does not know
		await page.route(/\/(keys|product\/\d+)$/, (route) => route.fulfill({ json: [] }));
		await loginWithExpiredToken(page, 'accepted');

		await page.goto(`/products/${BARCODE}`);
		await expect
			.poll(async () => (await storedTokens(page))?.refresh_token)
			.toBe('e2e-renewed-refresh-token');
		await expect(page.getByRole('heading', { name: product.product_name, level: 1 })).toBeVisible();
	});

	test('never sends an edit without a login', async ({ page }) => {
		await loginWithExpiredToken(page, 'rejected');
		const saves = countRequests(page, 'POST', '/cgi/product_jqm2.pl');
		// The real API answers 200 to an anonymous edit, although it ignores it
		await page.route(SAVE_ENDPOINT, (route) =>
			route.fulfill({ json: { status: 0, status_verbose: 'no user credentials' } })
		);

		await page.goto(`/products/${BARCODE}/edit`);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();
		await expect.poll(() => storedTokens(page)).toBeNull();

		const save = page.getByRole('button', { name: /save/i });
		const loginRequired = page.getByRole('alert').filter({ hasText: 'no longer logged in' });
		await save.click();
		await expect(loginRequired).toHaveCount(1);
		await save.click();
		await expect(loginRequired).toHaveCount(2);

		expect(saves.count).toBe(0);
		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}/edit$`));
	});

	test('saves after logging in again in another tab', async ({ page }) => {
		// Logged-in visitors also load the folksonomy tags, which the mock server does not know
		await page.route(/\/(keys|product\/\d+)$/, (route) => route.fulfill({ json: [] }));
		await loginWithExpiredToken(page, 'rejected');
		await page.goto(`/products/${BARCODE}/edit`);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();
		await expect.poll(() => storedTokens(page)).toBeNull();

		const otherTab = await page.context().newPage();
		await blockExternalHosts(otherTab);
		await loginAs(otherTab);
		await otherTab.goto('/loginrequired');
		const validToken = `Bearer ${(await storedTokens(otherTab)).access_token}`;

		// Like the real API, accept only the token of the new login
		const savedWith: (string | undefined)[] = [];
		await page.route(SAVE_ENDPOINT, async (route) => {
			const token = route.request().headers()['authorization'];
			savedWith.push(token);
			await (token === validToken
				? route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
				: route.fulfill({ status: 403, json: { status: 0, status_verbose: 'invalid token' } }));
		});
		const packagingSavedWith: (string | undefined)[] = [];
		await page.route(PACKAGING_ENDPOINT, async (route) => {
			const token = route.request().headers()['authorization'];
			packagingSavedWith.push(token);
			await (token === validToken
				? route.fulfill({ json: { status: 'success' } })
				: route.fulfill({ status: 403, json: { status: 'failure' } }));
		});

		await page.getByRole('button', { name: /save/i }).click();

		await expect(page.getByRole('alert').filter({ hasText: 'saved successfully' })).toBeVisible();
		await expect(page).toHaveURL(PRODUCT_URL);
		await expect(page.getByRole('heading', { name: product.product_name, level: 1 })).toBeVisible();
		expect(savedWith).toEqual([validToken]);
		expect(packagingSavedWith).toEqual([validToken]);
	});

	test('resends the packaging after the API answered 401', async ({ page }) => {
		await page.route(/\/(keys|product\/\d+)$/, (route) => route.fulfill({ json: [] }));
		await loginAs(page);
		await page.route(SAVE_ENDPOINT, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		const bodies: (string | null)[] = [];
		await page.route(PACKAGING_ENDPOINT, async (route) => {
			bodies.push(route.request().postData());
			await route.fulfill({ status: bodies.length === 1 ? 401 : 200, json: {} });
		});

		await page.goto(`/products/${BARCODE}/edit`);
		await page.getByRole('button', { name: /save/i }).click();

		await expect(page).toHaveURL(PRODUCT_URL);
		expect(bodies).toHaveLength(2);
		expect(bodies[0]).toContain('packagings');
		expect(bodies[1]).toBe(bodies[0]);
	});
});
