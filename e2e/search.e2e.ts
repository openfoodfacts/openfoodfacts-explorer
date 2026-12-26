import { text } from 'node:stream/consumers';
import { expect, test } from '@playwright/test';
import { blockExternalHosts } from './helpers';

test('CSV product links keep the site origin and active location', async ({
	page,
	isMobile,
	baseURL
}) => {
	await blockExternalHosts(page);
	const code = '3017620422003';
	const productPath = `/in-en/products/${code}`;
	await page.route('**/search', (route) =>
		route.fulfill({
			json: {
				hits: [{ code, product_name: 'Nutella' }],
				count: 1,
				page: 1,
				page_count: 1,
				page_size: 24
			}
		})
	);

	await page.goto(productPath);
	const search = page.getByRole('textbox', { name: 'Query or barcode' });
	const go = page.getByRole('button', { name: 'Go', exact: true });

	// Hydration can clear an early fill. Go is enabled once Svelte has the query.
	await expect(async () => {
		if (isMobile && !(await search.isVisible())) {
			await page.getByRole('button', { name: 'Search', exact: true }).click();
		}
		await search.fill('Nutella', { timeout: 1000 });
		await expect(go).toBeEnabled({ timeout: 500 });
	}).toPass({ timeout: 10_000 });
	await search.press('Enter');
	await expect(page).toHaveURL('/in-en/search?q=Nutella');

	const exportButton = page.getByRole('button', { name: 'Export CSV' });
	await expect(exportButton).toBeVisible();
	const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
	const csv = await text(await download.createReadStream());

	// This fixture has one row and no quoted fields.
	const [header, row] = csv.split(/\r?\n/);
	const urlColumn = header.split(',').indexOf('product_url');
	expect(urlColumn).toBeGreaterThanOrEqual(0);
	expect(row.split(',')[urlColumn]).toBe(new URL(productPath, baseURL).href);
});
