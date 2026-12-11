import { expect, test, type Page } from '@playwright/test';
import { blockExternalHosts, loginAs, parseMultipart } from './helpers';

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

/** Type values into the bulk edit dialog's input for `fieldLabel` and add them. */
async function addValues(page: Page, fieldLabel: string, values: string) {
	const input = page
		.getByRole('dialog')
		// An input with suggestions (a datalist) is a combobox
		.getByRole('combobox', { name: `Values to add to ${fieldLabel}` });
	await input.fill(values);
	await input.press('Enter');
}

/** Open the bulk edit dialog with the whole search page selected. */
async function openBulkEditForPage(page: Page) {
	await turnOnBulkActions(page);
	await page.goto(SEARCH_URL);
	const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
	await toolbar.getByRole('button', { name: 'Select this page' }).click();
	await toolbar.getByRole('button', { name: 'Edit selected' }).click();
	return page.getByRole('dialog');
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

		await toolbar.getByRole('button', { name: 'Edit selected' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByLabel('Field to update')).toHaveValue('categories');
		await addValues(page, 'Categories', 'en:teas, Herbal teas, en:teas');
		await dialog.getByRole('button', { name: 'Review changes' }).click();

		// Nothing is sent before the moderator confirms the preview
		await expect(dialog).toContainText('You are about to edit 3 products');
		for (const code of CODES) await expect(dialog).toContainText(code);
		expect(patches).toEqual([]);

		await dialog.getByRole('button', { name: 'Edit 3 products' }).click();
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
		await toolbar.getByRole('button', { name: 'Edit selected' }).click();

		const dialog = page.getByRole('dialog');
		await addValues(page, 'Categories', 'en:teas');
		await dialog.getByRole('button', { name: 'Review changes' }).click();
		await dialog.getByRole('button', { name: 'Edit 3 products' }).click();

		await expect(dialog).toContainText('3 / 3 done: 2 succeeded, 1 failed', { timeout: 10_000 });
		await expect(dialog.getByRole('listitem').filter({ hasText: 'Failed:' })).toContainText(
			CODES[1]
		);
	});

	test('add labels with the field picker', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		const patches = await recordPatches(page);

		const dialog = await openBulkEditForPage(page);
		await dialog.getByLabel('Field to update').selectOption('labels');
		await addValues(page, 'Labels, certifications, awards', 'en:organic');
		await dialog.getByRole('button', { name: 'Review changes' }).click();
		await expect(dialog).toContainText('To add to Labels, certifications, awards');
		await dialog.getByRole('button', { name: 'Edit 3 products' }).click();
		await expect(dialog).toContainText('3 / 3 done: 3 succeeded, 0 failed', { timeout: 10_000 });

		for (const patch of patches) {
			expect((patch.body as { product: object }).product).toEqual({
				labels_tags_add: ['en:organic']
			});
		}
	});

	test('add packaging through add_packaging, sending no other field', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		const posts: Record<string, string>[] = [];
		await page.route('**/cgi/product_jqm2.pl', async (route) => {
			const request = route.request();
			const fields = parseMultipart(request.postData() ?? '', request.headers()['content-type']);
			posts.push(fields);
			await route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } });
		});

		const dialog = await openBulkEditForPage(page);
		await dialog.getByLabel('Field to update').selectOption('packaging');
		await addValues(page, 'Packaging', 'Glass bottle');
		await dialog.getByRole('button', { name: 'Review changes' }).click();
		await dialog.getByRole('button', { name: 'Edit 3 products' }).click();
		await expect(dialog).toContainText('3 / 3 done: 3 succeeded, 0 failed', { timeout: 10_000 });

		expect(posts.map((fields) => fields.code)).toEqual(CODES);
		for (const fields of posts) {
			expect(Object.keys(fields).sort()).toEqual(['add_packaging', 'code', 'comment', 'lc']);
			expect(fields.add_packaging).toBe('Glass bottle');
		}
	});

	test('add a Folksonomy property', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		const properties: unknown[] = [];
		await page.route('http://localhost:4010/product', async (route) => {
			if (route.request().method() !== 'POST') return route.fallback();
			properties.push(route.request().postDataJSON());
			await route.fulfill({ json: 'ok' });
		});

		const dialog = await openBulkEditForPage(page);
		await dialog.getByLabel('Field to update').selectOption('folksonomy');
		await dialog.getByLabel('Property key').fill('vegan');
		await dialog.getByLabel('Property value').fill('yes');
		await dialog.getByRole('button', { name: 'Review changes' }).click();
		await expect(dialog).toContainText('vegan = yes');
		await dialog.getByRole('button', { name: 'Edit 3 products' }).click();
		await expect(dialog).toContainText('3 / 3 done: 3 succeeded, 0 failed', { timeout: 10_000 });

		expect(properties).toEqual(
			CODES.map((code) =>
				expect.objectContaining({ product: code, k: 'vegan', v: 'yes', owner: '', version: 1 })
			)
		);
	});

	test('copy the selected barcodes and peek at ingredients', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'Clipboard permissions are Chromium only');
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		await page.route('**/api/v3/product/*?*', async (route) => {
			const request = route.request();
			if (request.method() !== 'GET' || !request.url().includes('ingredients_text')) {
				return route.fallback();
			}
			await route.fulfill({
				json: { status: 'success', product: { ingredients_text: 'Green tea leaves' } }
			});
		});

		await turnOnBulkActions(page);
		await page.goto(SEARCH_URL);
		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });

		await page
			.getByRole('button', { name: new RegExp(`Show the ingredients of .*${CODES[0]}`) })
			.click();
		const peek = page.getByRole('dialog');
		await expect(peek).toContainText('Green tea leaves');
		await peek.getByRole('button', { name: 'Select this product' }).click();
		await peek.getByRole('button', { name: 'Close', exact: true }).click();
		await expect(toolbar).toContainText('1 product selected');

		await productCheckbox(page, CODES[2]).check();
		await toolbar.getByRole('button', { name: 'Copy barcodes' }).click();
		await expect(toolbar).toContainText('Copied');
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
			`${CODES[0]}\n${CODES[2]}`
		);
	});

	test('remember the last field and values', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);

		let dialog = await openBulkEditForPage(page);
		await dialog.getByLabel('Field to update').selectOption('stores');
		await addValues(page, 'Stores', 'Carrefour');
		await dialog.getByRole('button', { name: 'Cancel' }).click();

		// A new page load starts with nothing selected, but the dialog remembers the last choices
		await page.reload();
		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await toolbar.getByRole('button', { name: 'Select this page' }).click();
		await toolbar.getByRole('button', { name: 'Edit selected' }).click();
		dialog = page.getByRole('dialog');
		await expect(dialog.getByLabel('Field to update')).toHaveValue('stores');
		await expect(dialog.getByRole('list', { name: 'Values to add to Stores' })).toContainText(
			'Carrefour'
		);
	});

	test('stop sending edits when the moderator leaves the page mid-run', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		const patches = await recordPatches(page);

		await turnOnBulkActions(page);
		// Reach the results through an in-app link, so that Back is handled by the app
		// (as when a moderator browses) instead of reloading the page
		await page.evaluate(() => {
			const link = document.createElement('a');
			link.href = location.pathname.replace(/settings\/?$/, 'search?q=bulk-e2e');
			document.body.append(link);
			link.click();
		});
		await expect(page).toHaveURL(/\/search\?q=bulk-e2e/);
		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await toolbar.getByRole('button', { name: 'Select this page' }).click();
		await toolbar.getByRole('button', { name: 'Edit selected' }).click();
		const dialog = page.getByRole('dialog');
		await addValues(page, 'Categories', 'en:teas');
		await dialog.getByRole('button', { name: 'Review changes' }).click();
		await dialog.getByRole('button', { name: 'Edit 3 products' }).click();
		await expect(dialog).toContainText('1 / 3 done');

		await page.goBack();
		await expect(page).toHaveURL(/\/settings/);
		// Two more requests would have been sent by now without the stop on teardown
		await page.waitForTimeout(2500);
		expect(patches.length).toBeLessThan(3);
	});

	test('request the Folksonomy keys once, even when there are none', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		let keyRequests = 0;
		await page.route('http://localhost:4010/keys*', async (route) => {
			keyRequests++;
			await route.fulfill({ json: [] });
		});

		const dialog = await openBulkEditForPage(page);
		await dialog.getByLabel('Field to update').selectOption('folksonomy');
		await page.waitForTimeout(1000);
		expect(keyRequests).toBe(1);
	});

	test('explain failures in the interface language, with the server detail apart', async ({
		page
	}) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await mockPermissions(page, true);
		await page.route('**/api/v3/product/*', async (route) => {
			const request = route.request();
			if (request.method() === 'GET' && request.url().includes('ingredients_text')) {
				return route.abort('failed');
			}
			if (request.method() !== 'PATCH') return route.fallback();
			await route.fulfill({ status: 500, json: { status: 'failure' } });
		});

		await turnOnBulkActions(page);
		await page.goto(SEARCH_URL);

		// A network failure ends the loading state instead of spinning forever
		await page
			.getByRole('button', { name: new RegExp(`Show the ingredients of .*${CODES[0]}`) })
			.click();
		const peek = page.getByRole('dialog');
		await expect(peek).toContainText('The ingredients could not be loaded.');
		await peek.getByRole('button', { name: 'Close', exact: true }).click();

		const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
		await toolbar.getByRole('button', { name: 'Select this page' }).click();
		await toolbar.getByRole('button', { name: 'Edit selected' }).click();
		const dialog = page.getByRole('dialog');
		await addValues(page, 'Categories', 'en:teas');
		await dialog.getByRole('button', { name: 'Review changes' }).click();
		await dialog.getByRole('button', { name: 'Edit 3 products' }).click();
		await expect(dialog).toContainText('3 / 3 done: 0 succeeded, 3 failed', { timeout: 10_000 });
		await expect(dialog.getByRole('listitem').filter({ hasText: CODES[0] })).toContainText(
			'Not updated.'
		);
	});
});
