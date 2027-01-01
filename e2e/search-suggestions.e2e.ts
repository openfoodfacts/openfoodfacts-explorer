import { expect, test } from '@playwright/test';
import { blockExternalHosts } from './helpers';

for (const key of ['Enter', 'Space']) {
	test(`activates a focused search suggestion with ${key}`, async ({ page, isMobile }) => {
		await blockExternalHosts(page);
		await page.route('**/autocomplete?*', (route) =>
			route.fulfill({
				json: { options: [{ id: 'en:chocolate', text: 'Chocolate', taxonomy_name: 'categories' }] }
			})
		);
		await page.route('**/api/v3/taxonomy_suggestions?*', (route) =>
			route.fulfill({ json: { suggestions: [] } })
		);
		await page.goto('/in-en/compare');
		await expect(page.getByText('No products selected for comparison')).toBeVisible();
		if (isMobile) await page.getByRole('button', { name: 'Search', exact: true }).click();
		const input = page.getByRole('textbox', { name: 'Query or barcode' });
		await input.fill('choc');
		const suggestion = page.getByRole('button', { name: /Chocolate/ });
		await expect(suggestion).toBeVisible();
		if (isMobile) await suggestion.focus();
		else await input.press('Tab');
		await expect(suggestion).toBeFocused();
		await page.keyboard.press(key);
		await expect(page).toHaveURL(/\/search\?q=Chocolate$/);
	});
}
