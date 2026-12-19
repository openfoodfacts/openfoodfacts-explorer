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
	await page.locator('#basic-info > input[type="checkbox"]').check();
	return quantity;
}

test.describe('edit product', () => {
	for (const basis of ['100g', 'serving']) {
		test(`clears a removed additional nutrient per ${basis}`, async ({ page }) => {
			await loginAs(page);
			await blockExternalHosts(page);
			const fixture = loadFixture('product-rich');
			fixture.product.nutrition_data_per = basis;
			Object.assign(fixture.product.nutriments, {
				calcium: 0.003,
				calcium_100g: 0.003,
				calcium_serving: 0.003,
				calcium_value: 3,
				calcium_unit: 'mg'
			});
			await page.route(
				(url) => url.pathname === '/api/v3/product/' + BARCODE,
				(route) => route.fulfill({ json: fixture })
			);
			await page.route('**/cgi/nutrients.pl*', (route) =>
				route.fulfill({ json: { nutrients: [{ id: 'calcium', name: 'Calcium', unit: 'mg' }] } })
			);
			const saved = interceptSave(page, (route) =>
				route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
			);
			await page.goto(EDIT_URL);
			await page.locator('#nutrition > input[type="checkbox"]').check();
			const calcium = page.locator('#calcium-input');
			await expect(calcium).toHaveValue('3');
			await calcium.fill('');
			await page
				.locator('.join')
				.filter({ has: calcium })
				.getByRole('button', {
					name: 'Remove nutrient'
				})
				.click();
			await expect(calcium).toHaveCount(0);
			await page.getByRole('button', { name: /save/i }).click();
			const { body, headers } = await saved;
			expect(parseMultipart(body, headers['content-type'])).toMatchObject({
				nutrition_data_per: basis,
				nutriment_calcium: '',
				nutriment_calcium_unit: 'mg'
			});
		});
	}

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

		const nutritionToggle = page.locator('#nutrition > input[type="checkbox"]');
		await nutritionToggle.check();
		const carbohydrates = page.locator('#carbohydrates-input');
		await carbohydrates.fill('');
		await expect(carbohydrates).toHaveValue('');
		await carbohydrates.fill('58');

		await page.getByRole('button', { name: /save/i }).click();

		const { body, headers } = await saved;
		const form = parseMultipart(body, headers['content-type']);
		expect(form.code).toBe(BARCODE);
		expect(form.quantity).toBe('500 g');
		expect(form.nutriment_carbohydrates).toBe('58');
		expect(form.nutriment_proteins).toBe(String(product.nutriments.proteins_value));
		// Existing data must be sent back unchanged, not blanked
		expect(form.product_name_en).toBe(product.product_name_en);

		// A successful save returns to the product page
		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
	});

	test('saves a unit-only edit, a clear, zero, and swapped energy', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);

		const fixture = loadFixture('product-rich');
		fixture.product.nutriments.sodium_unit = 'mg';
		fixture.product.nutriments.sodium_value = 42.8;
		delete fixture.product.nutriments['energy-kj_100g'];
		await page.route(
			(url) => url.pathname === '/api/v3/product/' + BARCODE,
			(route) => route.fulfill({ json: fixture })
		);

		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		await page.goto(EDIT_URL);
		await page.locator('#nutrition > input[type="checkbox"]').check();

		const sodium = page.locator('#sodium-input');
		const sodiumUnit = page.locator('label').filter({ has: sodium }).getByRole('combobox');
		await expect(sodium).toHaveValue('42.8');
		await expect(sodiumUnit).toHaveValue('mg');
		await sodiumUnit.selectOption('g');
		await expect(sodium).toHaveValue('0.0428');
		await page.locator('#carbohydrates-input').fill('');
		await page.locator('#sugars-input').fill('0');
		await page.getByRole('button', { name: 'Swap units' }).click();
		await page.getByRole('button', { name: /save/i }).click();

		const { body, headers } = await saved;
		const form = parseMultipart(body, headers['content-type']);
		expect(form).toMatchObject({
			nutrition_data_per: '100g',
			nutriment_sodium: '0.0428',
			nutriment_sodium_unit: 'g',
			nutriment_carbohydrates: '',
			nutriment_sugars: '0',
			nutriment_proteins: String(product.nutriments.proteins_value),
			nutriment_proteins_unit: product.nutriments.proteins_unit,
			'nutriment_energy-kj': String(product.nutriments['energy-kcal_100g']),
			'nutriment_energy-kcal': String(product.nutriments.energy_100g)
		});
		expect(form).not.toHaveProperty('nutriment_energy');
	});

	test('displays and saves milligrams per serving', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const fixture = loadFixture('product-rich');
		fixture.product.nutrition_data_per = 'serving';
		fixture.product.nutriments.sodium = 0.0428;
		fixture.product.nutriments.sodium_serving = 0.0428;
		fixture.product.nutriments.sodium_value = 42.8;
		fixture.product.nutriments.sodium_unit = 'mg';
		delete fixture.product.nutriments['energy-kj_serving'];
		delete fixture.product.nutriments['energy-kcal_serving'];
		delete fixture.product.nutriments.energy_serving;
		await page.route(
			(url) => url.pathname === '/api/v3/product/' + BARCODE,
			(route) => route.fulfill({ json: fixture })
		);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		await page.goto(EDIT_URL);
		await page.locator('#nutrition > input[type="checkbox"]').check();
		await expect(page.locator('#sodium-input')).toHaveValue('42.8');
		await expect(
			page.getByRole('status').filter({ hasText: 'Enter energy per serving' })
		).toBeVisible();
		await page.locator('#sodium-input').fill('50');
		await page.getByRole('button', { name: /save/i }).click();
		const { body, headers } = await saved;
		expect(parseMultipart(body, headers['content-type'])).toMatchObject({
			nutrition_data_per: 'serving',
			nutriment_sodium: '50',
			nutriment_sodium_unit: 'mg'
		});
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
});
