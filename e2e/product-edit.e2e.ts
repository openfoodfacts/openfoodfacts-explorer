import { expect, test, type Page, type Route } from '@playwright/test';
import { blockExternalHosts, loadFixture, loginAs, parseMultipart } from './helpers';

const BARCODE = '3017620422003';
const product = loadFixture('product-rich').product;
const EDIT_URL = `/products/${BARCODE}/edit`;
// Endpoint the SDK posts to when saving (see addOrEditProductV2 in @openfoodfacts/openfoodfacts-nodejs)
const SAVE_ENDPOINT = '**/cgi/product_jqm2.pl';

/** Answers the save request and resolves with what the app sent. */
function interceptSave(page: Page, respond: (route: Route) => Promise<void>) {
	return new Promise<{ body: string; headers: Record<string, string> }>((resolve) => {
		void page.route(SAVE_ENDPOINT, async (route) => {
			const request = route.request();
			resolve({ body: request.postData() ?? '', headers: request.headers() });
			await respond(route);
		});
	});
}

/** The form sections are accordions that start collapsed on small screens. */
async function quantityField(page: Page) {
	const quantity = page.locator('#quantity');
	// The page renders client-side: wait for the form before deciding whether it is collapsed
	await quantity.waitFor({ state: 'attached' });
	if (!(await quantity.isVisible())) {
		// DaisyUI draws the accordion's checkbox over its title, so toggle the checkbox itself
		await page
			.getByText('Basic Information', { exact: true })
			.filter({ visible: true })
			.first()
			.locator('xpath=preceding-sibling::input[@type="checkbox"]')
			.check();
	}
	return quantity;
}

/** Opens the Nutrition accordion if collapsed and returns the fat input. */
async function fatField(page: Page) {
	const fat = page.locator('#fat-input');
	await fat.waitFor({ state: 'attached' });
	if (!(await fat.isVisible())) {
		await page
			.getByText('Nutrition', { exact: true })
			.filter({ visible: true })
			.first()
			.locator('xpath=preceding-sibling::input[@type="checkbox"]')
			.check();
	}
	return fat;
}

test.describe('edit product', () => {
	test('redirects visitors who are not logged in', async ({ page }) => {
		await blockExternalHosts(page);
		await page.goto(EDIT_URL);
		await expect(page).toHaveURL(/loginrequired/);
	});

	test('sends the edited fields when saving', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);

		await page.goto(EDIT_URL);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();

		// Edit one field and leave the rest untouched
		const quantity = await quantityField(page);
		await expect(quantity).toHaveValue(product.quantity);
		await quantity.fill('500 g');

		await page.getByRole('button', { name: /save/i }).click();

		const { body, headers } = await saved;
		const form = parseMultipart(body, headers['content-type']);
		expect(form.code).toBe(BARCODE);
		expect(form.quantity).toBe('500 g');
		// Existing data must be sent back unchanged, not blanked
		expect(form.product_name_en).toBe(product.product_name_en);

		// A successful save returns to the product page
		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
	});

	test('keeps the user on the form when saving fails', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ status: 500, json: { status: 0, status_verbose: 'error' } })
		);

		await page.goto(EDIT_URL);
		const quantity = await quantityField(page);
		await quantity.fill('500 g');
		await page.getByRole('button', { name: /save/i }).click();
		await saved;
		// The request being sent does not mean the app has handled the 500 yet: wait for the error toast
		await expect(
			page.getByRole('alert').filter({ hasText: 'Failed to save product' })
		).toBeVisible();

		// Still on the edit page, with the user's input intact
		await expect(page).toHaveURL(new RegExp(`${EDIT_URL}$`));
		await expect(quantity).toHaveValue('500 g');
	});

	test('sends the edited fat value when saving', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);

		await page.goto(EDIT_URL);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();

		const fat = await fatField(page);
		await expect(fat).toHaveValue(String(product.nutriments.fat));
		await fat.fill('42');

		await page.getByRole('button', { name: /save/i }).click();

		const { body, headers } = await saved;
		const form = parseMultipart(body, headers['content-type']);
		expect(form.nutrition_data_per).toBe('100g');
		expect(form.nutriment_fat).toBe('42');
		expect(form.nutriment_sugars).toBe(String(product.nutriments.sugars_100g));
	});

	test('preserves serving basis and other _serving nutrients when editing a _serving-only product', async ({
		page
	}) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const servingFixture = structuredClone(loadFixture('product-rich'));
		servingFixture.product.nutriments = {
			fat: 3,
			fat_serving: 3,
			fat_unit: 'g',
			sugars: 1.5,
			sugars_serving: 1.5,
			sugars_unit: 'g'
		};
		await page.route(`**/api/v3/product/${BARCODE}*`, (route) =>
			route.fulfill({ json: servingFixture })
		);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);

		await page.goto(EDIT_URL);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();

		const fat = await fatField(page);
		await expect(fat).toHaveValue('3');
		await fat.fill('5');

		await page.getByRole('button', { name: /save/i }).click();

		const { body, headers } = await saved;
		const form = parseMultipart(body, headers['content-type']);
		expect(form.nutrition_data_per).toBe('serving');
		expect(form.nutriment_fat).toBe('5');
		expect(form.nutriment_sugars).toBe('1.5');
	});
});
