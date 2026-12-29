import { expect, test } from '@playwright/test';
import { blockExternalHosts } from './helpers';

test.use({ serviceWorkers: 'block' });

test('shows the store name of a price as text, not as markup', async ({ page }) => {
	const storeName = '<a href="https://example.com">Fake offer</a>';
	await blockExternalHosts(page);
	await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
	await page.route(
		(url) => url.port === '4010' && url.pathname === '/api/v1/prices',
		(route) =>
			route.fulfill({
				headers: {
					// The prices client sends credentials, so a wildcard origin is refused
					'access-control-allow-origin': 'http://localhost:4173',
					'access-control-allow-credentials': 'true'
				},
				json: {
					items: [
						{
							id: 1,
							price: 2.5,
							currency: 'EUR',
							location_id: 1,
							location: { id: 1, osm_lat: 45, osm_lon: 9, osm_display_name: storeName }
						}
					],
					page: 1,
					pages: 1,
					size: 1,
					total: 1
				}
			})
	);

	await page.goto('/products/3017620422003');
	await page.locator('.leaflet-marker-icon').click();

	const popup = page.locator('.leaflet-popup-content');
	await expect(popup).toContainText(storeName);
	await expect(popup.getByRole('link')).toHaveCount(0);
});
