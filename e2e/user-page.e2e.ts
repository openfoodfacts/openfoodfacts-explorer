import { expect, test } from '@playwright/test';
import { blockExternalHosts, loadFixture, loginAs } from './helpers';

type Product = { ingredients_text?: string };

// The lists of this user are built in e2e/mock-server.mjs: 3 created, 60 edited and
// 0 photographed copies of the rich product, numbered from 1.
const USER = 'e2e-tester';

const rich = loadFixture('product-rich').product;

test.describe('user page', () => {
	test.beforeEach(async ({ page }) => {
		await blockExternalHosts(page);
	});

	test('shows up to six complete cards per list and hides empty lists', async ({ page }) => {
		const response = await page.goto(`/users/${USER}`);
		expect(response?.status()).toBe(200);
		// Only the card fields are embedded in the page
		expect(await response?.text()).not.toContain('ingredients_text');

		const created = page.locator('section', { hasText: 'Has Created' });
		const edited = page.locator('section', { hasText: 'Has Edited' });
		await expect(created.locator('product-card')).toHaveCount(3);
		await expect(edited.locator('product-card')).toHaveCount(6);
		await expect(page.getByText('Has Photographed')).toHaveCount(0);

		// Everything the card reads reaches it
		const card = created.locator('product-card').first();
		await expect(card).toContainText('Product 1');
		await expect(card).toContainText(rich.quantity);
		const product = await card.evaluate((el) => (el as unknown as { product: object }).product);
		expect(product).toEqual({
			code: '1',
			product_name: 'Product 1',
			brands: rich.brands,
			quantity: rich.quantity,
			image_front_small_url: rich.image_front_small_url,
			image_front_url: rich.image_front_url,
			product_type: rich.product_type,
			nutriscore_grade: rich.nutriscore_grade,
			nova_group: rich.nova_group,
			ecoscore_grade: rich.ecoscore_grade,
			greenscore_grade: rich.ecoscore_grade
		});
	});

	test('"View all" opens the full, paginated facet list', async ({ page }) => {
		await page.goto(`/users/${USER}`);
		// The layout can move until the page runs in the browser, which would lose the click
		await expect(page.locator('product-card').first()).toContainText('Product 1');
		await page.getByRole('link', { name: 'View all edits' }).click();

		await expect(page).toHaveURL(new RegExp(`/facets/editors/${USER}$`));
		const cards = page.locator('product-card');
		await expect(cards).toHaveCount(50);
		// The full page still loads full products, not only the card fields
		const ingredients = () =>
			cards
				.first()
				.evaluate((el) => (el as unknown as { product?: Product }).product?.ingredients_text);
		await expect.poll(ingredients).toBe(rich.ingredients_text);

		await page.getByRole('link', { name: '2', exact: true }).click();
		await expect(page).toHaveURL(/page=2/);
		await expect(cards).toHaveCount(10);
		await expect(cards.last()).toContainText('Product 60');
	});

	test('sends the access token when a signed-in user opens the page', async ({ page }) => {
		await loginAs(page, USER);
		await page.goto(`/users/${USER}`);
		// The cards only have text once the page runs in the browser
		await expect(page.locator('product-card').first()).toContainText('Product 1');
		await page.getByRole('link', { name: 'View all edits' }).click();
		await expect(page).toHaveURL(/\/facets\/editors\//);

		// Going back loads the lists from the browser, where the token is
		const request = page.waitForRequest(
			(req) => req.url().includes(`/facets/editors/${USER}.json?fields=`) && req.method() === 'GET'
		);
		await page.goBack();
		expect(await (await request).headerValue('authorization')).toMatch(/^Bearer /);
		await expect(page.locator('product-card')).toHaveCount(9);
	});

	for (const [reason, user] of [
		['a list fails with a server error', 'e2e-server-error'],
		['a 404 has no product list, as for an unknown user', 'e2e-404-no-list'],
		['a 404 has no count', 'e2e-404-no-count'],
		['a 404 has a count above 0', 'e2e-404-count'],
		['a 404 contains products', 'e2e-404-products']
	]) {
		test(`shows the error page when ${reason}`, async ({ page }) => {
			const response = await page.goto(`/users/${user}`);
			expect(response?.status()).toBe(500);
			await expect(
				page.getByText(`Unable to load "editors" facet for user "${user}"`)
			).toBeVisible();
		});
	}
});
