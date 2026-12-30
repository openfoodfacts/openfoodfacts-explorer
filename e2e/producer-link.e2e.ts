import { expect, test } from '@playwright/test';
import { blockExternalHosts, loadFixture } from './helpers';

test.use({ serviceWorkers: 'block' });

const fixture = loadFixture('product-rich');

for (const [link, clickable] of [
	['javascript:alert(1)', false],
	['HTTPS://example.com/product', true]
] as const) {
	test(`producer link ${link} is ${clickable ? '' : 'not '}clickable`, async ({ page }) => {
		await blockExternalHosts(page);
		await page.route(
			(url) => url.port === '4010' && url.pathname === '/api/v3/product/3017620422003',
			(route) =>
				route.fulfill({
					headers: {
						'access-control-allow-origin': 'http://localhost:4173',
						'access-control-allow-credentials': 'true'
					},
					json: { ...fixture, product: { ...fixture.product, link } }
				})
		);

		// A client-side navigation, so the product is loaded by the browser and can be stubbed
		await page.goto('/');
		await page.waitForLoadState('networkidle');
		await page.evaluate(() => {
			const anchor = document.createElement('a');
			anchor.href = '/products/3017620422003';
			document.body.append(anchor);
			anchor.click();
		});

		await expect(page.getByText(link, { exact: true })).toBeVisible();
		await expect(page.locator(`a[href="${link}"]`)).toHaveCount(clickable ? 1 : 0);
	});
}
