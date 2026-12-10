import { expect, test } from '@playwright/test';

test('home page loads without page errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (err) => errors.push(err.message));

	const response = await page.goto('/');

	expect(response?.ok()).toBe(true);
	await expect(page.locator('main, body')).toBeVisible();
	expect(errors).toEqual([]);
});

test('anonymous visitors see the number of distinct product creators', async ({ page }) => {
	let browserAggregateRequests = 0;
	await page.route(
		(url) => url.pathname === '/aggregate',
		(route) => {
			browserAggregateRequests++;
			return route.abort();
		}
	);
	await page.goto('/');

	const count = page.locator('a[href$="/facets/contributors"] h2');
	await count.scrollIntoViewIfNeeded();
	await expect(count).toHaveText('742');
	expect(browserAggregateRequests).toBe(0);
});
