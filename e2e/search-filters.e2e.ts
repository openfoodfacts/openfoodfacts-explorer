import { expect, test, type Page } from '@playwright/test';
import { blockExternalHosts } from './helpers';

test.use({ serviceWorkers: 'block' });

const FILTER = 'code:("3017620422003")';

/** Opens a search whose browser requests are answered without any product. */
async function openSearch(page: Page, query: string) {
	await blockExternalHosts(page);
	await page.route(
		(url) => url.port === '4010' && url.pathname === '/search',
		(route) =>
			route.fulfill({
				headers: {
					// The search client sends credentials, so a wildcard origin is refused
					'access-control-allow-origin': 'http://localhost:4173',
					'access-control-allow-credentials': 'true'
				},
				json: { hits: [], count: 0, page: 1, page_count: 0, page_size: 24, charts: {} }
			})
	);
	await page.goto(`/world-en/search?${new URLSearchParams({ q: query })}`);
	// The filters are handled on the client, so wait for hydration
	await page.waitForLoadState('networkidle');
}

const button = (page: Page, name: string) =>
	page.getByRole('button', { name, exact: true }).filter({ visible: true });
const query = (page: Page) => new URL(page.url()).searchParams.get('q');
const notice = (page: Page) => page.getByText('A search without text needs at least one filter.');

for (const name of ['Clear All', 'Remove 3017620422003 filter']) {
	test(`"${name}" keeps the last filter of a search without text`, async ({ page }) => {
		await openSearch(page, FILTER);

		await button(page, name).click();

		await expect(notice(page)).toBeVisible();
		await expect(button(page, 'Remove 3017620422003 filter')).toBeVisible();
		expect(query(page)).toBe(FILTER);
	});
}

test('a last filter with " AND " in its value is kept too', async ({ page }) => {
	const filter = 'brands:("Salt AND Pepper")';
	await openSearch(page, filter);

	await button(page, 'Clear All').click();

	await expect(notice(page)).toBeVisible();
	expect(query(page)).toBe(filter);
});

test('the last filter can be removed when the search has text', async ({ page }) => {
	await openSearch(page, `chocolate AND ${FILTER}`);

	await button(page, 'Clear All').click();

	await expect.poll(() => query(page)).toBe('chocolate');
	await expect(notice(page)).toBeHidden();
});

test('the last filter can be switched from include to exclude', async ({ page, isMobile }) => {
	test.skip(isMobile, 'the filters sidebar is desktop only');
	await openSearch(page, FILTER);

	await button(page, 'Exclude (NOT) 3017620422003').click();

	await expect(button(page, 'Remove exclude 3017620422003 filter')).toBeVisible();
	await expect(notice(page)).toBeHidden();
	await expect.poll(() => query(page)).toBe(`-${FILTER}`);
});
