import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { blockExternalHosts, loadFixture, loginAs, parseMultipart } from './helpers';

const BARCODE = '3017620422003';
const EDIT_URL = `/products/${BARCODE}/edit`;

async function openEditor(page: Page, fixture: ReturnType<typeof loadFixture>) {
	await loginAs(page);
	await blockExternalHosts(page);
	await page.route(
		(url) => url.pathname === '/api/v3/product/' + BARCODE,
		(route) => route.fulfill({ json: fixture })
	);
	await page.route('**/cgi/nutrients.pl*', (route) =>
		route.fulfill({ json: { nutrients: [{ id: 'calcium', name: 'Calcium', unit: 'g' }] } })
	);
	await page.route('**/api/v3/current-user/permissions', (route) =>
		route.fulfill({ json: { status: 'success', user: { moderator: 1, admin: 0 } } })
	);
	await page.goto(EDIT_URL);
	await page.locator('#nutrition > input[type="checkbox"]').check();
}

async function capture(page: Page, info: TestInfo, name: string) {
	const path = info.outputPath(name + '.png');
	if (await page.locator('#nutrition').count()) {
		await page.locator('#nutrition').screenshot({ path });
	} else {
		await page.screenshot({ path, fullPage: true });
	}
	await info.attach(name, { path, contentType: 'image/png' });
}

async function save(page: Page, info: TestInfo) {
	const request = page.waitForRequest('**/cgi/product_jqm2.pl');
	await page.route('**/cgi/product_jqm2.pl', (route) =>
		route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
	);
	await page.getByRole('button', { name: /^save$/i }).click();
	const sent = await request;
	const fields = parseMultipart(sent.postData() ?? '', sent.headers()['content-type']);
	const path = info.outputPath('submitted-fields.json');
	await writeFile(path, JSON.stringify(fields, null, 2));
	await info.attach('submitted-fields', { path, contentType: 'application/json' });
	await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
	return fields;
}

// Independent oracles: explicit blanks clear fields; zero is a value; wiping and
// re-entering a label must save that label. 1 g = 1000 mg; 10 g fat = 90 kcal.
for (const basis of ['100g', 'serving']) {
	for (const initial of [10, 0]) {
		test(`wipe and restore original mass values and replacement energy per ${basis}, original ${initial}`, async ({
			page
		}, info) => {
			const fixture = loadFixture('product-rich');
			fixture.product.nutrition_data_per = basis;
			Object.assign(fixture.product.nutriments, {
				fat: initial,
				fat_value: initial,
				fat_100g: initial,
				fat_serving: initial,
				calcium: initial,
				calcium_value: initial,
				calcium_100g: initial,
				calcium_serving: initial,
				calcium_unit: 'g'
			});
			await openEditor(page, fixture);
			await expect(page.locator('#calcium-input')).toHaveValue(String(initial));
			await page.getByRole('button', { name: 'Remove all nutrient values' }).click();
			await expect(page.locator('#fat-input')).toHaveValue('');
			await page.locator('#fat-input').fill(String(initial));
			await page
				.locator('#nutrition select')
				.filter({ has: page.locator('option[value="calcium"]') })
				.selectOption('calcium');
			await page.locator('#calcium-input').fill(String(initial));
			await page.locator('#energy-kj-input').fill('420');
			await page.locator('#energy-kcal-input').fill('100');
			await page.getByRole('button', { name: 'Swap units' }).click();
			await expect(page.locator('#energy-kj-input')).toHaveValue('100');
			await expect(page.locator('#energy-kcal-input')).toHaveValue('420');
			await page.getByRole('button', { name: 'Swap units' }).click();
			await capture(page, info, 'restored-editor');
			const fields = await save(page, info);
			expect(fields).toMatchObject({
				nutrition_data_per: basis,
				nutriment_fat: String(initial),
				nutriment_calcium: String(initial),
				'nutriment_energy-kj': '420',
				'nutriment_energy-kcal': '100',
				nutriment_carbohydrates: ''
			});
			expect(fields).not.toHaveProperty('nutriment_energy');
		});
	}
}

test('mass validation uses grams while displaying and saving mg and micrograms', async ({
	page
}, info) => {
	const fixture = loadFixture('product-rich');
	Object.assign(fixture.product.nutriments, {
		carbohydrates: 1,
		carbohydrates_value: 1,
		carbohydrates_100g: 1,
		carbohydrates_unit: 'g',
		sugars: 0.5,
		sugars_100g: 0.5,
		sugars_value: 500,
		sugars_unit: 'mg'
	});
	await openEditor(page, fixture);
	const sugars = page.locator('#sugars-input');
	await expect(sugars).toHaveValue('500');
	await expect(sugars).not.toHaveAccessibleName(/Sugars cannot be greater/);
	await sugars.fill('1500');
	await expect(sugars).toHaveAccessibleName(/Sugars cannot be greater/);
	await sugars.fill('500');
	await expect(sugars).not.toHaveAccessibleName(/Sugars cannot be greater/);
	const unit = page.locator('label').filter({ has: sugars }).getByRole('combobox');
	await unit.selectOption('µg');
	await expect(sugars).toHaveValue('500000');
	await sugars.fill('600000');
	await expect(sugars).not.toHaveAccessibleName(/Sugars cannot be greater/);
	await capture(page, info, 'micrograms-editor');
	expect(await save(page, info)).toMatchObject({
		nutriment_sugars: '600000',
		nutriment_sugars_unit: 'µg',
		nutriment_carbohydrates: '1'
	});
});

test('missing serving energy note disappears when comparable serving energy is entered', async ({
	page
}, info) => {
	const fixture = loadFixture('product-rich');
	fixture.product.nutrition_data_per = 'serving';
	Object.assign(fixture.product.nutriments, {
		'energy-kj_100g': 3765.6,
		'energy-kcal_100g': 900,
		energy_100g: 3765.6
	});
	for (const nutrient of [
		'fat',
		'carbohydrates',
		'proteins',
		'fiber',
		'fibers',
		'alcohol',
		'salt',
		'sugars'
	]) {
		const value = nutrient === 'fat' ? 10 : 0;
		Object.assign(fixture.product.nutriments, {
			[nutrient]: value,
			[`${nutrient}_serving`]: value,
			[`${nutrient}_value`]: value,
			[`${nutrient}_unit`]: 'g'
		});
	}
	for (const key of ['energy_serving', 'energy-kj_serving', 'energy-kcal_serving']) {
		delete fixture.product.nutriments[key];
	}
	await openEditor(page, fixture);
	const note = page.getByRole('status').filter({ hasText: 'Enter energy per serving' });
	const mismatch = page.getByText(
		'Energy from macronutrients differs from declared energy by more than 10%',
		{ exact: true }
	);
	await expect(note).toBeVisible();
	await expect(mismatch).toHaveCount(0);
	await capture(page, info, 'missing-serving-energy-note');
	await page.locator('#energy-kcal-input').fill('90');
	await expect(note).toHaveCount(0);
	await expect(mismatch).toHaveCount(0);
	await page.locator('#energy-kcal-input').fill('45');
	await expect(mismatch).toBeVisible();
	await page.locator('#energy-kcal-input').fill('90');
	expect(await save(page, info)).toMatchObject({
		nutrition_data_per: 'serving',
		'nutriment_energy-kcal': '90',
		nutriment_fat: '10'
	});
});

for (const phrase of ['"salt AND pepper"', '"salt: AND pepper']) {
	test(`filter changes preserve search phrase ${phrase}`, async ({ page }, info) => {
		await blockExternalHosts(page);
		await page.route('**/cgi/attribute_groups.pl*', (route) => route.fulfill({ json: [] }));
		const requests: { q?: string }[] = [];
		await page.route('**/search', async (route) => {
			requests.push(route.request().postDataJSON());
			await route.fulfill({
				json: {
					hits: [],
					count: 0,
					page: 1,
					page_count: 0,
					page_size: 24,
					facets: {
						brands: { name: 'brands', items: [{ key: 'Lindt', name: 'Lindt', count: 1 }] }
					}
				}
			});
		});
		await page.goto('/world-en');
		await page.waitForLoadState('networkidle');
		if (info.project.name === 'mobile') {
			await page.getByRole('button', { name: 'Search', exact: true }).click();
		}
		const search = page.getByRole('textbox', { name: 'Query or barcode' });
		await search.fill(phrase + ' AND brands:("Lindt")');
		const go = page.getByRole('button', { name: 'Go', exact: true });
		await expect(go).toBeEnabled();
		await go.click();
		await expect(page).toHaveURL(/\/search\?q=/);
		if (info.project.name === 'mobile') {
			const brands = page
				.locator('#facets details')
				.filter({ has: page.locator('summary', { hasText: 'Brands' }) });
			if ((await brands.getAttribute('open')) === null) await brands.locator('summary').click();
		}
		await page
			.getByRole('button', { name: 'Remove include filter', exact: true })
			.filter({ visible: true })
			.first()
			.click();
		await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(phrase);
		await expect.poll(() => requests.at(-1)?.q).toBe(phrase);
		if (info.project.name === 'mobile') {
			const brands = page
				.locator('#facets details')
				.filter({ has: page.locator('summary', { hasText: 'Brands' }) });
			if ((await brands.getAttribute('open')) === null) await brands.locator('summary').click();
		}
		await page
			.getByRole('button', { name: 'Include Lindt', exact: true })
			.filter({ visible: true })
			.first()
			.click();
		await expect
			.poll(() => new URL(page.url()).searchParams.get('q'))
			.toBe(phrase + ' AND brands:("Lindt")');
		await expect.poll(() => requests.at(-1)?.q).toBe(phrase + ' AND brands:("Lindt")');
		await capture(page, info, 'quoted-search-with-filter');
		const path = info.outputPath('search-requests.json');
		await writeFile(path, JSON.stringify(requests, null, 2));
		await info.attach('search-requests', { path, contentType: 'application/json' });
	});
}
