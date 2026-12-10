import { expect, test } from '@playwright/test';

test('home page loads without page errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (err) => errors.push(err.message));

	const response = await page.goto('/');

	expect(response?.ok()).toBe(true);
	await expect(page.locator('main, body')).toBeVisible();
	expect(errors).toEqual([]);
});

test('home shows the contributor count when the browser cannot reach the facet API', async ({
	page
}) => {
	await page.route('**/facets/contributors.json*', (route) => route.abort());
	await page.goto('/');

	const count = page.locator('a[href$="/facets/contributors"] h2');
	await count.scrollIntoViewIfNeeded();
	await expect(count).toHaveText('742');
});
