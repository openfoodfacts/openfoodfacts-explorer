import { expect, test } from '@playwright/test';
import { blockExternalHosts, loadFixture } from './helpers';

// Barcodes map to fixtures in e2e/mock-server.mjs. The rich one is a real product recorded
// by e2e/record-fixtures.sh, so expectations are read from it instead of being repeated here.
const RICH = '3017620422003';
const SPARSE = '2000000000008';
const REV_LOOKUP_FAILED = '2000000000009';
const UNKNOWN = '8000000000006';

const rich = loadFixture('product-rich').product;

test.describe('product page', () => {
	test.beforeEach(async ({ page }) => {
		// Recorded data points at real image hosts: keep the test offline
		await blockExternalHosts(page);
	});

	test('renders a complete product', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));

		const response = await page.goto(`/products/${RICH}`);
		expect(response?.status()).toBe(200);

		await expect(page.getByRole('heading', { name: rich.product_name, level: 1 })).toBeVisible();
		await expect(page.getByText(rich.quantity).first()).toBeVisible();

		// Tag lists link to the matching facet pages
		await expect(
			page.getByRole('link', { name: rich.categories_tags_en[0], exact: true })
		).toBeVisible();
		await expect(
			page.getByRole('link', { name: rich.countries_tags_en[0], exact: true })
		).toBeVisible();

		// Knowledge panels referenced from the root panel are rendered as cards
		await expect(page.getByRole('heading', { name: 'Health', level: 2 })).toBeVisible();
		await expect(
			page.getByRole('heading', { name: 'Product information', level: 2 })
		).toBeVisible();

		expect(errors).toEqual([]);
	});

	test('renders a product with almost no data', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));

		const response = await page.goto(`/products/${SPARSE}`);
		expect(response?.status()).toBe(200);

		// Falls back to the barcode when there is no name, and invites the user to add data
		await expect(page.getByRole('heading', { name: SPARSE })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Edit product' }).first()).toBeVisible();

		// No panels came back, so there is no health card
		await expect(page.getByRole('heading', { name: 'Health', level: 2 })).toHaveCount(0);

		expect(errors).toEqual([]);
	});

	// The API normalizes these barcodes to 13 digits and returns the product with a warning
	for (const [barcode, normalized] of [
		['049000006346', '0049000006346'],
		['02000000000008', '2000000000008']
	]) {
		test(`renders a product from a ${barcode.length} digit barcode`, async ({ page }) => {
			const errors: string[] = [];
			page.on('pageerror', (err) => errors.push(err.message));

			const response = await page.goto(`/products/${barcode}`);
			expect(response?.status()).toBe(200);

			await expect(page.getByRole('heading', { name: normalized, exact: true })).toBeVisible();

			expect(errors).toEqual([]);
		});
	}

	test('does not mark a ?rev= page as old when the latest revision lookup fails', async ({
		page
	}) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));

		const response = await page.goto(`/products/${REV_LOOKUP_FAILED}?rev=1`);
		expect(response?.status()).toBe(200);

		await expect(page.getByRole('heading', { name: REV_LOOKUP_FAILED })).toBeVisible();
		await expect(page.getByText('You are viewing an old version of this product')).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Edit product' }).first()).toBeVisible();

		expect(errors).toEqual([]);
	});

	test('shows a 404 page for an unknown barcode', async ({ page }) => {
		const response = await page.goto(`/products/${UNKNOWN}`);

		expect(response?.status()).toBe(404);

		// An unknown product gets its own invitation to add it, not the generic 404 page
		await expect(
			page.getByRole('heading', { name: "We don't know this product yet!" })
		).toBeVisible();
		await expect(page.getByText(UNKNOWN)).toBeVisible();
	});
});
