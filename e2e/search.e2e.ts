import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { blockExternalHosts } from './helpers';

test('CSV product links keep the site origin and active location', async ({ page, isMobile }) => {
	await blockExternalHosts(page);
	const code = '3017620422003';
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

	await page.goto(`/in-en/products/${code}`);
	if (isMobile) await page.getByRole('button', { name: 'Search', exact: true }).click();
	const search = page.getByRole('textbox', { name: 'Query or barcode' });
	await search.fill('Nutella');
	await search.press('Enter');

	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Export CSV' }).click()
	]);
	const csv = await readFile(await download.path(), 'utf8');
	expect(csv).toContain(`${new URL(page.url()).origin}/in-en/products/${code}`);
});
