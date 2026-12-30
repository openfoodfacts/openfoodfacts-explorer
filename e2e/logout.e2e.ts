import { expect, test } from '@playwright/test';
import { blockExternalHosts, loginAs } from './helpers';

const BARCODE = '3017620422003';

test.describe('logout', () => {
	for (const [from, to] of [
		[`/fr-en/products/${BARCODE}`, `/fr-en/products/${BARCODE}`],
		[`/fr-en/products/${BARCODE}/edit`, `/fr-en/products/${BARCODE}`],
		['/fr-en/dashboard', '/fr-en'],
		['/fr-en/loginrequired', '/fr-en'],
		['/fr-en/oauth/logout/callback', '/fr-en']
	]) {
		test(`from ${from} returns to ${to}`, async ({ page, isMobile }) => {
			await loginAs(page);
			await blockExternalHosts(page);
			// Keycloak ends the session and sends the browser back with the same state
			await page.route('**/protocol/openid-connect/logout?*', async (route) => {
				const params = new URL(route.request().url()).searchParams;
				const callback = new URL(params.get('post_logout_redirect_uri')!);
				callback.searchParams.set('state', params.get('state')!);
				// WebKit cannot fulfil a request with a redirect status, so the page redirects itself
				await route.fulfill({
					contentType: 'text/html',
					body: `<script>location.replace(${JSON.stringify(callback.toString())})</script>`
				});
			});

			await page.goto(from);
			// The user menu is rendered only once the client has read the token, so the page is hydrated
			await expect(
				page.getByRole('button', { name: 'Logout', includeHidden: true }).first()
			).toBeAttached();
			if (isMobile) {
				await page.locator('button[aria-controls]').filter({ visible: true }).first().click();
			} else {
				await page.locator('.dropdown > [role="button"]').filter({ visible: true }).first().click();
			}
			const callbackLoaded = page.waitForURL(/\/oauth\/logout\/callback\?state=/, {
				waitUntil: 'commit'
			});
			await page.getByRole('button', { name: 'Logout' }).filter({ visible: true }).click();
			await callbackLoaded;

			await expect(page).toHaveURL((url) => url.pathname === to);
		});
	}
});
