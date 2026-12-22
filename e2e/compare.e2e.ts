import { expect, test } from '@playwright/test';

test('Escape cancels a comparison rename without clearing the previous title', async ({ page }) => {
	await page.goto('/in-en/compare');
	await expect(page.getByText('No products selected for comparison')).toBeVisible();
	const heading = page.getByRole('heading', { level: 1 });
	const input = page.getByPlaceholder('Enter comparison title...');

	await heading.click();
	await input.fill('Breakfast');
	await input.press('Enter');
	await expect(heading).toContainText('Breakfast');

	await heading.click();
	await input.fill('Snack');
	await input.press('Escape');
	await expect(heading).toContainText('Breakfast');
});
