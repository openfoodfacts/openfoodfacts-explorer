import { expect, test } from '@playwright/test';
import { blockExternalHosts, loginAs } from './helpers';

const FEED_URL =
	'https://raw.githubusercontent.com/openfoodfacts/smooth-app_assets/refs/heads/main/prod/tagline/web/main.json';

test.use({ locale: 'en-US' });

test('dashboard news follows the selected interface language', async ({ page }) => {
	await loginAs(page);
	await blockExternalHosts(page);
	await page.route(/\/facets\/(contributors|editors|photographers)\/[^/]+\.json\?/, (route) =>
		route.fulfill({ json: { count: 0, products: [] } })
	);
	await page.route(/\/api\/v1\/(challenges|users\/[^/]+\/badges)\?/, (route) =>
		route.fulfill({ json: { items: [] } })
	);
	await page.route(FEED_URL, (route) =>
		route.fulfill({
			json: {
				news: {
					community_update: {
						translations: {
							default: { title: 'Community news' },
							fr: { title: 'Nouvelles de la communauté' }
						}
					}
				},
				tagline_feed: { default: { news: [{ id: 'community_update' }] } }
			}
		})
	);

	await page.goto('/world-fr/dashboard');
	const news = page.locator('news-feed');
	await expect(news.getByRole('heading', { level: 3 })).toHaveText('Nouvelles de la communauté');
});
