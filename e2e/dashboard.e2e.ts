import { expect, test } from '@playwright/test';
import { blockExternalHosts, loginAs } from './helpers';

const FEED_URL =
	'https://raw.githubusercontent.com/openfoodfacts/smooth-app_assets/refs/heads/main/prod/tagline/web/main.json';

test.use({ locale: 'en-US' });

test.beforeEach(async ({ page }) => {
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
						start_date: '2000-01-01',
						end_date: '2099-12-31',
						translations: {
							default: { title: 'Community news' },
							fr: { title: 'Nouvelles de la communauté' },
							fr_CA: { title: 'Nouvelles du Canada' }
						}
					}
				},
				tagline_feed: { default: { news: [{ id: 'community_update' }] } }
			}
		})
	);
});

test('dashboard news follows the selected interface language', async ({ page }) => {
	await page.goto('/world-fr/dashboard');
	const news = page.locator('news-feed');
	await expect(news.getByRole('heading', { level: 3 })).toHaveText('Nouvelles de la communauté');
});

test.describe('French Canadian browser', () => {
	test.use({ locale: 'fr-CA' });

	test('dashboard news keeps the regional translation', async ({ page }) => {
		await page.goto('/world-fr/dashboard');
		const news = page.locator('news-feed');
		await expect(news.getByRole('heading', { level: 3 })).toHaveText('Nouvelles du Canada');
	});

	test('dashboard news keeps the regional translation after client-side navigation', async ({
		page
	}) => {
		await page.goto('/world-fr/dashboard');
		const news = page.locator('news-feed').getByRole('heading', { level: 3 });
		await expect(news).toHaveText('Nouvelles du Canada');
		const timeOrigin = await page.evaluate(() => performance.timeOrigin);

		await page.getByRole('link', { name: 'OpenFoodFacts Explorer' }).click();
		await expect(page).toHaveURL(/\/world-fr\/?$/);
		await page.goBack();
		await expect(page).toHaveURL(/\/world-fr\/dashboard$/);
		expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
		await expect(news).toHaveText('Nouvelles du Canada');
	});
});
