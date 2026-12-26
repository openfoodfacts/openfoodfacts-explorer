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

/** Accepts the nutrition saves and collects what the app sent in each. */
async function recordNutritionSaves(page: Page) {
	const sent: { input_sets: { per: string; nutrients: Record<string, unknown> }[] }[] = [];
	await page.route('**/api/v3.6/product/*', async (route) => {
		if (route.request().method() !== 'PATCH') return route.fallback();
		sent.push(route.request().postDataJSON().product.nutrition);
		await route.fulfill({ json: { status: 'success' } });
	});
	return sent;
}

/** The form sections are accordions that start collapsed on small screens. */
async function sectionField(page: Page, isMobile: boolean, section: string, selector: string) {
	const field = page.locator(selector);
	// The page renders client-side: wait for the form before opening the section
	await field.waitFor({ state: 'attached' });
	if (isMobile) {
		// DaisyUI draws the accordion's checkbox over its title, so toggle the checkbox itself
		await page
			.getByText(section, { exact: true })
			.filter({ visible: true })
			.first()
			.locator('xpath=preceding-sibling::input[@type="checkbox"]')
			.check();
	}
	await expect(field).toBeVisible();
	return field;
}

const quantityField = (page: Page, isMobile: boolean) =>
	sectionField(page, isMobile, 'Basic Information', '#quantity');

test.describe('edit product', () => {
	test('redirects visitors who are not logged in', async ({ page }) => {
		await blockExternalHosts(page);
		await page.goto(EDIT_URL);
		await expect(page).toHaveURL(/loginrequired/);
	});

	test('sends the edited fields when saving', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);

		await page.goto(EDIT_URL);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();

		// Edit one field and leave the rest untouched
		const quantity = await quantityField(page, isMobile);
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

	test('saves the edited nutrient for each chosen quantity', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		const nutrition: unknown[] = [];
		await page.route('**/api/v3.6/product/*', async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			nutrition.push(route.request().postDataJSON().product.nutrition);
			await route.fulfill({ json: { status: 'success' } });
		});

		await page.goto(EDIT_URL);
		const fat = await sectionField(page, isMobile, 'Nutritional Information', '#fat-input');
		await expect(fat).toHaveValue('30.9');
		await fat.fill('42');
		await page.getByRole('checkbox', { name: 'Per serving' }).check();
		await page.locator('#fat-serving-input').fill('6');

		await page.getByRole('button', { name: /save/i }).click();

		const { body, headers } = await saved;
		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
		// The general save must not write nutrition values too: it would compete with the v3 request
		const form = parseMultipart(body, headers['content-type']);
		expect(Object.keys(form).filter((key) => key.startsWith('nutri'))).toEqual([]);

		const set = { source: 'packaging', preparation: 'as_sold' };
		expect(nutrition).toEqual([
			{
				input_sets: [
					{ ...set, per: '100g', nutrients: { fat: { value_string: '42', unit: 'g' } } },
					{ ...set, per: 'serving', nutrients: { fat: { value_string: '6', unit: 'g' } } }
				]
			}
		]);
	});

	test('deletes a saved nutrient that is cleared and then removed', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		void interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		const nutrition: unknown[] = [];
		await page.route('**/api/v3.6/product/*', async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			nutrition.push(route.request().postDataJSON().product.nutrition);
			await route.fulfill({ json: { status: 'success' } });
		});

		await page.goto(EDIT_URL);
		const calcium = await sectionField(page, isMobile, 'Nutritional Information', '#calcium-input');
		await calcium.fill('');
		await page.getByRole('button', { name: 'Remove nutrient' }).click();
		await expect(calcium).toBeHidden();
		await page.getByRole('button', { name: /save/i }).click();

		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
		const set = { source: 'packaging', preparation: 'as_sold', per: '100g' };
		expect(nutrition).toEqual([{ input_sets: [{ ...set, nutrients: { calcium: null } }] }]);
	});

	test('sends a reverted value again after a later step failed', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		void interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		const fatSent: string[] = [];
		await page.route('**/api/v3.6/product/*', async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			const [set] = route.request().postDataJSON().product.nutrition.input_sets;
			fatSent.push(set.nutrients.fat.value_string);
			await route.fulfill({ json: { status: 'success' } });
		});
		// Packaging is saved after nutrition
		await page.route('**/api/v3/product/*', async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			await route.fulfill({ status: 500, json: { status: 'failure' } });
		});

		await page.goto(EDIT_URL);
		const fat = await sectionField(page, isMobile, 'Nutritional Information', '#fat-input');
		const save = page.getByRole('button', { name: /save/i });
		await fat.fill('42');
		await save.click();
		await expect(
			page.getByRole('alert').filter({ hasText: 'Failed to save product' })
		).toBeVisible();

		await fat.fill('30.9');
		await save.click();

		await expect.poll(() => fatSent).toEqual(['42', '30.9']);
	});

	test('shows the stored fiber and saves it under the same id', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		void interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		const sent = await recordNutritionSaves(page);

		await page.goto(EDIT_URL);
		const fiber = await sectionField(page, isMobile, 'Nutritional Information', '#fiber-input');
		await expect(fiber).toHaveValue('4.5');
		await fiber.fill('5');
		await page.getByRole('button', { name: /save/i }).click();

		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
		expect(sent[0].input_sets[0].nutrients).toEqual({ fiber: { value_string: '5', unit: 'g' } });
	});

	test('saves per 100 ml for a product that had no values yet', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		void interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		await page.route('**/api/v3.6/product/*', (route) =>
			route.fulfill({ json: { status: 'success', product: {} } })
		);
		const sent = await recordNutritionSaves(page);

		await page.goto(EDIT_URL);
		const fat = await sectionField(page, isMobile, 'Nutritional Information', '#fat-input');
		await page.getByRole('combobox', { name: 'Reference quantity' }).selectOption('100ml');
		await fat.fill('2');
		await page.getByRole('button', { name: /save/i }).click();

		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
		expect(sent[0].input_sets[0].per).toBe('100ml');
	});

	test('removes all values also from a column that is not shown', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await page.route('**/api/v3/current-user/permissions', (route) =>
			route.fulfill({ json: { status: 'success', user: { moderator: 1, admin: 0 } } })
		);
		void interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		const sent = await recordNutritionSaves(page);

		await page.goto(EDIT_URL);
		await sectionField(page, isMobile, 'Nutritional Information', '#fat-input');
		await page.getByRole('checkbox', { name: 'Per 100 g' }).uncheck();
		await page.getByRole('button', { name: 'Remove all nutrient values' }).click();
		await page.getByRole('button', { name: /save/i }).click();

		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
		expect(sent[0].input_sets[0].nutrients).toEqual({
			fat: null,
			sugars: null,
			fiber: null,
			calcium: null
		});
	});

	test('sends every value again after a save that had deleted them', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		void interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		const sent = await recordNutritionSaves(page);
		// Packaging is saved last, and fails so the user stays on the form
		let packagingFails = true;
		await page.route('**/api/v3/product/*', async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			const status = packagingFails ? 'success_with_errors' : 'success';
			await route.fulfill({ json: { status } });
		});

		await page.goto(EDIT_URL);
		await sectionField(page, isMobile, 'Nutritional Information', '#fat-input');
		const noNutrition = page.getByRole('checkbox', {
			name: 'No nutrition information on the product'
		});
		const save = page.getByRole('button', { name: /save/i });
		// A hidden column loses its values too, so it has to be sent again as well
		await page.getByRole('checkbox', { name: 'Per 100 g' }).uncheck();
		await noNutrition.check();
		await save.click();
		await expect(
			page.getByRole('alert').filter({ hasText: 'Failed to save product' })
		).toBeVisible();

		packagingFails = false;
		await noNutrition.uncheck();
		await save.click();

		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
		expect(sent[0].input_sets[0].nutrients).toEqual({
			fat: { value_string: '30.9', unit: 'g' },
			sugars: { value_string: '56.3', unit: 'g' },
			fiber: { value_string: '4.5', unit: 'g' },
			calcium: { value_string: '110', unit: 'mg' }
		});
	});

	test('saves the submitted product when the user goes back while saving', async ({
		page,
		isMobile
	}) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const answer = Promise.withResolvers<void>();
		const saved = interceptSave(page, async (route) => {
			await answer.promise;
			await route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } });
		});
		const patched: string[] = [];
		await page.route('**/api/v3.6/product/*', async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			patched.push(new URL(route.request().url()).pathname);
			await route.fulfill({ json: { status: 'success' } });
		});

		// Reach the edit page from another one, so that going back reuses the page component
		await page.goto('/products/2000000000008/edit');
		await quantityField(page, isMobile);
		await page.evaluate((href) => {
			const link = document.createElement('a');
			link.href = href;
			document.body.append(link);
			link.click();
		}, EDIT_URL);
		const fat = await sectionField(page, isMobile, 'Nutritional Information', '#fat-input');
		await expect(fat).toHaveValue('30.9');
		await fat.fill('42');
		await page.getByRole('button', { name: /save/i }).click();
		await saved;

		await page.goBack();
		// The URL changes at once: wait for the other product to have replaced the form
		await expect(page.locator('#fat-input')).not.toHaveValue('42');
		answer.resolve();

		await expect.poll(() => patched).toEqual([`/api/v3.6/product/${BARCODE}`]);
	});

	test('keeps the user on the form when saving fails', async ({ page, isMobile }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		// Hold the answer back to look at the page while the save is still running
		const answer = Promise.withResolvers<void>();
		const saved = interceptSave(page, async (route) => {
			await answer.promise;
			await route.fulfill({ status: 500, json: { status: 0, status_verbose: 'error' } });
		});

		await page.goto(EDIT_URL);
		const quantity = await quantityField(page, isMobile);
		await quantity.fill('500 g');
		await page.getByRole('button', { name: /save/i }).click();
		await saved;

		// The page is blocked, also against Esc
		const savingDialog = page.getByRole('dialog', { name: 'Saving your changes' });
		await expect(savingDialog).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(savingDialog).toBeVisible();
		// Shortcuts must not act on the blocked page either
		await page.keyboard.press('Shift+?');
		await expect(page.getByRole('heading', { name: 'Keyboard Shortcuts' })).toBeHidden();
		answer.resolve();
		// The request being sent does not mean the app has handled the 500 yet: wait for the error toast
		await expect(
			page.getByRole('alert').filter({ hasText: 'Failed to save product' })
		).toBeVisible();

		// Still on the edit page, usable again, with the user's input intact
		await expect(savingDialog).toBeHidden();
		await expect(page).toHaveURL(new RegExp(`${EDIT_URL}$`));
		await expect(quantity).toHaveValue('500 g');
	});
});
