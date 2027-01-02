import { expect, test } from '@playwright/test';
import { blockExternalHosts } from './helpers';

const card = (n: number) => `
	<article class="faq-card" id="q${n}" data-category="topic"><details>
		<summary><span class="faq-category-badge">Topic</span><h3>Question ${n}.</h3></summary>
		<div class="faq-answer"><div class="faq-answer-inner"><p>Answer</p></div></div>
	</details></article>`;
const cards = Array.from({ length: 40 }, (_, i) => card(i + 1)).join('');

test('a link to a question hidden by the search clears the search and shows it', async ({
	page
}) => {
	await blockExternalHosts(page);
	await page.route('https://world.openfoodfacts.org/faq?*', (route) =>
		route.fulfill({
			contentType: 'text/html',
			headers: { 'access-control-allow-origin': '*' },
			body: `<div id="main_column"><div class="faq-wrapper"><main>${cards}</main></div></div>`
		})
	);
	// The FAQ is only stubbed in the browser, so reach it with a client-side navigation
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	await page.getByRole('link', { name: 'FAQ', exact: true }).click();

	const search = page.locator('article input[type="search"]');
	const goToHash = (hash: string) => page.evaluate((value) => (location.hash = value), hash);

	await search.fill('Question 1.');
	await expect(page.locator('#q30')).toBeHidden();
	await goToHash('q1');
	await expect(page.locator('#q1 details')).toHaveAttribute('open');
	await expect(search).toHaveValue('Question 1.');

	await goToHash('q30');
	await expect(search).toHaveValue('');
	await expect(page.locator('#q30 details')).toHaveAttribute('open');
	await expect(page.locator('#q30')).toBeInViewport();
});
