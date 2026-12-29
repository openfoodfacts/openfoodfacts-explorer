import { expect, test } from '@playwright/test';
import { blockExternalHosts, loadFixture } from './helpers';

test('Escape cancels a comparison rename without clearing the previous title', async ({ page }) => {
	await page.goto('/in-en/compare');
	await expect(page.getByText('No products selected for comparison')).toBeVisible();
	const heading = page.getByRole('heading', { level: 1 });
	const input = page.getByPlaceholder('Enter comparison title...');

	await heading.click();
	await input.fill('Breakfast');
	await input.press('Enter');
	await expect(heading).toContainText('Breakfast');

	await heading.click();
	await input.fill('Snack');
	await input.press('Escape');
	await expect(heading).toContainText('Breakfast');
});

test('reloads fresh product data and migrates old saved product snapshots', async ({ page }) => {
	await blockExternalHosts(page);
	const product = loadFixture('product-rich').product;
	await page.addInitScript(
		(snapshot) => {
			if (localStorage.getItem('compareProducts') === null) {
				localStorage.setItem('compareProducts', JSON.stringify([snapshot]));
			}
		},
		{
			...product,
			product_name: 'Old product name',
			nutriments: { ...product.nutriments, sugars_100g: 999.9 }
		}
	);

	await page.goto('/in-en/compare');
	await expect(
		page.getByText(product.product_name, { exact: true }).filter({ visible: true }).first()
	).toBeVisible();
	await expect(page.getByText('Old product name', { exact: true })).toHaveCount(0);
	const mobileNutrients = page.getByRole('button', { name: /Nutrients \/ 100g:/ });
	if (await mobileNutrients.isVisible()) await mobileNutrients.click();
	await expect(page.getByText(/999\.9/)).toHaveCount(0);
	await expect(page.getByText(/56\.3/).filter({ visible: true }).first()).toBeVisible();

	await expect
		.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('compareProducts') || '[]')))
		.toEqual([{ code: product.code }]);

	await page.reload();
	await expect(
		page.getByText(product.product_name, { exact: true }).filter({ visible: true }).first()
	).toBeVisible();
});

test('keeps unavailable barcodes without showing stale product data', async ({ page }) => {
	await blockExternalHosts(page);
	const code = '8000000000006';
	await page.addInitScript((code) => {
		localStorage.setItem(
			'compareProducts',
			JSON.stringify([{ code, product_name: 'Unavailable old name' }])
		);
	}, code);
	await page.goto('/in-en/compare');
	await expect(page.getByText('Some products could not be loaded.')).toBeVisible();
	await expect(page.getByText(code, { exact: true })).toBeVisible();
	await expect(page.getByText('Unavailable old name', { exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'Remove', exact: true }).click();
	await expect(page.getByText('No products selected for comparison')).toBeVisible();
});
