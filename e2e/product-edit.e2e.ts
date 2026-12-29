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

	// The brands are stored as "Ferrero, Nutella", so the second tag starts with a space
	for (const [tag, existing] of [
		['Ferrero', 'Nutella'],
		['Nutella', 'Ferrero']
	]) {
		test(`merges ${tag} into ${existing} when it is renamed to it`, async ({ page }) => {
			const errors: string[] = [];
			page.on('pageerror', (err) => errors.push(err.message));
			await loginAs(page);
			await blockExternalHosts(page);
			const saved = interceptSave(page, (route) =>
				route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
			);

			await page.goto(EDIT_URL);
			await quantityField(page);
			await page.getByRole('button', { name: tag, exact: true }).dblclick();
			await page.keyboard.type(existing);
			await page.keyboard.press('Enter');

			await expect(page.getByRole('button', { name: tag, exact: true })).toHaveCount(0);
			await expect(page.getByRole('button', { name: existing, exact: true })).toHaveCount(1);

			await page.getByRole('button', { name: /save/i }).click();
			const { body, headers } = await saved;
			expect(parseMultipart(body, headers['content-type']).brands.trim()).toBe(existing);
			expect(errors).toEqual([]);
		});
	}

	test('does not add a tag that is already there', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);

		await page.goto(EDIT_URL);
		await quantityField(page);
		const nutella = page.getByRole('button', { name: 'Nutella', exact: true });
		const brands = page.locator('.form-control').filter({ has: nutella });
		await brands.getByRole('textbox').fill('Nutella');
		await brands.getByRole('textbox').press('Enter');

		await expect(brands.getByRole('textbox')).toHaveValue('');
		await expect(nutella).toHaveCount(1);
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
