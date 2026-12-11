import { expect, test } from '@playwright/test';

test('home page loads without page errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (err) => errors.push(err.message));

	const response = await page.goto('/');

	expect(response?.ok()).toBe(true);
	await expect(page.locator('main')).toBeVisible();
	expect(errors).toEqual([]);
});

test('skip-to-content link moves keyboard focus to the main landmark', async ({ page }) => {
	await page.goto('/');
	await page.waitForURL((url) => url.pathname !== '/');

	const main = page.locator('main#main-content');
	await expect(main).toBeVisible();

	await page.keyboard.press('Tab');
	const skipLink = page.getByRole('link', { name: /skip to main content/i });
	await expect(skipLink).toBeFocused();
	await expect(skipLink).toBeVisible();

	await page.keyboard.press('Enter');
	await expect(main).toBeFocused();
});
