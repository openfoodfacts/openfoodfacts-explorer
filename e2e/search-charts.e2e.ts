import { expect, test, type Page } from '@playwright/test';
import { blockExternalHosts } from './helpers';

test.use({ serviceWorkers: 'block' });

/** Stubs the browser's search calls. The page 2 results stay pending until `release` is called. */
async function stubSearch(page: Page) {
	const chartRequests: { langs: string[] }[] = [];
	let release = () => {};
	const gate = new Promise<void>((resolve) => (release = resolve));

	await page.route(
		(url) => url.port === '4010' && url.pathname === '/search',
		async (route) => {
			const body = route.request().postDataJSON() ?? {};
			// The charts are asked for with a one-product search, apart from the result list
			if (body.page_size === 1) chartRequests.push(body);
			const current = Number(body.page ?? 1);
			if (current === 2) await gate;
			await route.fulfill({
				headers: {
					// The search client sends credentials, so a wildcard origin is refused
					'access-control-allow-origin': 'http://localhost:4173',
					'access-control-allow-credentials': 'true'
				},
				json: {
					// No hits, so no product details are requested; the count keeps charts and pagination
					hits: [],
					count: 48,
					page: current,
					page_count: 2,
					page_size: 24,
					charts: {}
				}
			});
		}
	);

	return { release: () => release(), chartRequests };
}

/** Opens / and then page 1 of a search, both as history entries, with the charts shown. */
async function openSearchWithCharts(page: Page, path = '/search?q=chocolate') {
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	// A client-side navigation, so the page load runs in the browser and can be stubbed
	await page.evaluate((href) => {
		const link = document.createElement('a');
		link.href = href;
		document.body.append(link);
		link.click();
	}, path);
	await page.getByRole('button', { name: /Advanced view|Vue avancée/ }).click();
	await page.getByRole('button', { name: /Show Graphs|Afficher les graphiques/ }).click();
}

const removeChart = (page: Page) => page.getByRole('button', { name: /^Remove .* chart$/ }).first();

test.beforeEach(async ({ page }) => {
	await blockExternalHosts(page);
});

test('removing a chart does not add a history entry', async ({ page }) => {
	await stubSearch(page);
	await openSearchWithCharts(page);

	await removeChart(page).click();
	await expect(page).toHaveURL(/charts=/);

	await page.goBack();
	await expect(page).toHaveURL(/\/world-en$/);
});

test('removing a chart while page 2 loads keeps page 1 in history', async ({ page }) => {
	const { release } = await stubSearch(page);
	await openSearchWithCharts(page);

	await page.locator('a[href*="page=2"]').first().click();
	await removeChart(page).click();
	release();
	await expect(page).toHaveURL(/page=2/);
	await expect(page).toHaveURL(/charts=/);

	await page.goBack();
	await expect(page).toHaveURL(/\/search\?q=chocolate$/);
});

test('charts are requested in the language of the page', async ({ page }) => {
	const { chartRequests } = await stubSearch(page);
	await openSearchWithCharts(page, '/world-fr/search?q=chocolat');

	await expect.poll(() => chartRequests.map((request) => request.langs)).toEqual([['fr']]);
});

test('removing a chart fetches the remaining ones only once', async ({ page }) => {
	const { chartRequests } = await stubSearch(page);
	await openSearchWithCharts(page);
	await expect.poll(() => chartRequests.length).toBe(1);

	await removeChart(page).click();
	await expect(page).toHaveURL(/charts=/);
	await page.waitForLoadState('networkidle');

	expect(chartRequests).toHaveLength(2);
});
