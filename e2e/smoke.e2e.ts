import { expect, test } from '@playwright/test';

test('home page loads without page errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (err) => errors.push(err.message));

	const response = await page.goto('/');

	expect(response?.ok()).toBe(true);
	await expect(page.locator('main, body')).toBeVisible();
	expect(errors).toEqual([]);
});
