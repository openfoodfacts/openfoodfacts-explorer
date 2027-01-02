import { createHash } from 'node:crypto';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
	blockExternalHosts,
	loadFixture,
	loginAs,
	loginWithExpiredToken,
	storedTokens
} from './helpers';

// WebKit may never report `networkidle` after a reload while a service worker is running
test.use({ serviceWorkers: 'block' });

const BARCODE = '3017620422003';
const product = loadFixture('product-rich').product;
const PRODUCT_URL = new RegExp(`/products/${BARCODE}$`);
// Saving sends the product to SAVE_ENDPOINT, then its packaging as a PATCH to PACKAGING_ENDPOINT
const SAVE_ENDPOINT = '**/cgi/product_jqm2.pl';
const PACKAGING_ENDPOINT = `**/api/v3/product/${BARCODE}`;
const TOKEN_ENDPOINT = '**/openid-connect/token';
// What the dashboard requests with the login: the permissions and the contribution counts
const DASHBOARD_API = /\/current-user\/permissions|\/(contributors|editors|photographers)\//;

/** Counts the requests the page sends to an endpoint. */
function countRequests(page: Page, method: string, path: string) {
	const counter = { count: 0 };
	page.on('request', (request) => {
		if (request.method() === method && new URL(request.url()).pathname.endsWith(path)) {
			counter.count++;
		}
	});
	return counter;
}

test.describe('expired session', () => {
	test.beforeEach(async ({ page }) => {
		await blockExternalHosts(page);
	});

	test('shows a public page, also after a reload, when the refresh is rejected', async ({
		page
	}) => {
		const refreshes = countRequests(page, 'POST', '/openid-connect/token');
		const heading = page.getByRole('heading', { name: product.product_name, level: 1 });
		await loginWithExpiredToken(page, 'rejected');

		await page.goto(`/products/${BARCODE}`);
		// The server renders the page without a session: wait until the browser has tried to refresh
		await expect.poll(() => storedTokens(page)).toBeNull();
		await page.waitForLoadState('networkidle');
		await expect(heading).toBeVisible();
		expect(refreshes.count).toBe(1);

		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(heading).toBeVisible();
		expect(await storedTokens(page)).toBeNull();
		expect(refreshes.count).toBe(1);
	});

	test('stays logged in when the refresh succeeds', async ({ page }) => {
		// Logged-in visitors also load the folksonomy tags, which the mock server does not know
		await page.route(/\/(keys|product\/\d+)$/, (route) => route.fulfill({ json: [] }));
		await loginWithExpiredToken(page, 'accepted');

		await page.goto(`/products/${BARCODE}`);
		await expect
			.poll(async () => (await storedTokens(page))?.refresh_token)
			.toBe('e2e-renewed-refresh-token');
		await expect(page.getByRole('heading', { name: product.product_name, level: 1 })).toBeVisible();
	});

	test('never sends an edit without a login', async ({ page }) => {
		await loginWithExpiredToken(page, 'rejected');
		const saves = countRequests(page, 'POST', '/cgi/product_jqm2.pl');
		// The real API answers 200 to an anonymous edit, although it ignores it
		await page.route(SAVE_ENDPOINT, (route) =>
			route.fulfill({ json: { status: 0, status_verbose: 'no user credentials' } })
		);

		await page.goto(`/products/${BARCODE}/edit`);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();
		await expect.poll(() => storedTokens(page)).toBeNull();

		const save = page.getByRole('button', { name: /save/i });
		const loginRequired = page.getByRole('alert').filter({ hasText: 'no longer logged in' });
		await save.click();
		await expect(loginRequired).toHaveCount(1);
		await save.click();
		await expect(loginRequired).toHaveCount(2);

		expect(saves.count).toBe(0);
		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}/edit$`));
	});

	test('saves after logging in again in another tab', async ({ page }) => {
		// Logged-in visitors also load the folksonomy tags, which the mock server does not know
		await page.route(/\/(keys|product\/\d+)$/, (route) => route.fulfill({ json: [] }));
		await loginWithExpiredToken(page, 'rejected');
		await page.goto(`/products/${BARCODE}/edit`);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();
		await expect.poll(() => storedTokens(page)).toBeNull();

		const otherTab = await page.context().newPage();
		await blockExternalHosts(otherTab);
		await loginAs(otherTab);
		await otherTab.goto('/loginrequired');
		const validToken = `Bearer ${(await storedTokens(otherTab)).access_token}`;

		// Like the real API, accept only the token of the new login
		const savedWith: (string | undefined)[] = [];
		await page.route(SAVE_ENDPOINT, async (route) => {
			const token = route.request().headers()['authorization'];
			savedWith.push(token);
			await (token === validToken
				? route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
				: route.fulfill({ status: 403, json: { status: 0, status_verbose: 'invalid token' } }));
		});
		const packagingSavedWith: (string | undefined)[] = [];
		await page.route(PACKAGING_ENDPOINT, async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			const token = route.request().headers()['authorization'];
			packagingSavedWith.push(token);
			await (token === validToken
				? route.fulfill({ json: { status: 'success' } })
				: route.fulfill({ status: 403, json: { status: 'failure' } }));
		});

		await page.getByRole('button', { name: /save/i }).click();

		await expect(page.getByRole('alert').filter({ hasText: 'saved successfully' })).toBeVisible();
		await expect(page).toHaveURL(PRODUCT_URL);
		await expect(page.getByRole('heading', { name: product.product_name, level: 1 })).toBeVisible();
		expect(savedWith).toEqual([validToken]);
		expect(packagingSavedWith).toEqual([validToken]);
	});

	test('resends the packaging after the API answered 401', async ({ page }) => {
		await page.route(/\/(keys|product\/\d+)$/, (route) => route.fulfill({ json: [] }));
		await loginAs(page);
		await page.route(SAVE_ENDPOINT, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		const bodies: (string | null)[] = [];
		const tokens: string[] = [];
		await page.route(PACKAGING_ENDPOINT, async (route) => {
			if (route.request().method() !== 'PATCH') return route.fallback();
			bodies.push(route.request().postData());
			tokens.push(route.request().headers()['authorization']);
			await route.fulfill({ status: bodies.length === 1 ? 401 : 200, json: {} });
		});

		await page.goto(`/products/${BARCODE}/edit`);
		const oldToken = `Bearer ${(await storedTokens(page)).access_token}`;
		await page.getByRole('button', { name: /save/i }).click();

		await expect(page).toHaveURL(PRODUCT_URL);
		expect(bodies).toHaveLength(2);
		expect(bodies[0]).toContain('packagings');
		expect(bodies[1]).toBe(bodies[0]);
		expect(tokens[0]).toBe(oldToken);
		expect(tokens[1]).toMatch(/^Bearer ./);
		expect(tokens[1]).not.toBe(oldToken);
	});

	test.describe('open dashboard', () => {
		/** Opens the dashboard with a login that looks valid, then lets the API refuse its token. */
		async function openDashboardWithRefusedToken(page: Page) {
			await loginAs(page);
			// The mock server does not know the prices API. The dashboard hides what it cannot load
			await page.route('**/api/v1/**', (route) => route.abort());
			let refuse = () => {};
			const opened = new Promise<void>((resolve) => (refuse = resolve));
			await page.route(DASHBOARD_API, async (route) => {
				// Like the real API, answer requests without a token, except for the permissions
				const isPublic = !route.request().url().includes('permissions');
				if (isPublic && !route.request().headers()['authorization']) {
					return route.fulfill({ json: { count: 1234, products: [] } });
				}
				await opened;
				await route.fulfill({ status: 401, json: {} });
			});

			await page.goto('/dashboard');
			await expect(page.getByRole('heading', { level: 1 })).toContainText('e2e-tester');
			const refresh = page.waitForRequest(TOKEN_ENDPOINT);
			refuse();
			await refresh;
		}

		test('goes to the login page when the login turns out to be expired', async ({ page }) => {
			await page.route(TOKEN_ENDPOINT, (route) =>
				route.fulfill({ status: 400, json: { error: 'invalid_grant' } })
			);

			await openDashboardWithRefusedToken(page);

			await expect(page).toHaveURL(/\/openid-connect\/auth\?/);
		});

		test('comes back after logging in again, and stays in the history', async ({ page }) => {
			await page.route('**/api/v1/**', (route) => route.abort());
			await page.route(DASHBOARD_API, (route) =>
				route.fulfill({ json: { count: 1234, products: [] } })
			);
			await loginWithExpiredToken(page, 'rejected');
			const login = page.getByRole('link', { name: 'Log in', exact: true });
			const greeting = page.getByRole('heading', { level: 1 }).filter({ hasText: 'e2e-tester' });

			// The redirect to the login page may interrupt this navigation
			await page.goto('/dashboard', { waitUntil: 'commit' });
			await login.click();
			await expect(page).toHaveURL(/\/dashboard$/);
			await expect(greeting).toBeVisible();

			await page.goBack();
			await expect(login).toBeVisible();
			await page.goBack();
			await expect(page).toHaveURL(/\/dashboard$/);
			await expect(greeting).toBeVisible();
		});

		test('stays open when Keycloak is down', async ({ page }) => {
			await page.route(TOKEN_ENDPOINT, (route) => route.abort());

			await openDashboardWithRefusedToken(page);

			// The counts are public, so they appear once the refresh has failed
			await expect(page.getByText('1,234', { exact: true })).toHaveCount(3);
			await expect(page.getByRole('heading', { level: 1 })).toContainText('e2e-tester');
			await expect(page).toHaveURL(/\/dashboard$/);
			expect(await storedTokens(page)).not.toBeNull();
		});

		/** Opens the dashboard, lets its login expire, and presses a link until that is found out. */
		async function pressLinkWithExpiredLogin(
			page: Page,
			link: Locator,
			addHref?: string,
			press = () => page.mouse.down()
		) {
			let expired = false;
			await loginAs(page);
			await page.route('**/api/v1/**', (route) => route.abort());
			await page.route(DASHBOARD_API, (route) =>
				expired && route.request().headers()['authorization']
					? route.fulfill({ status: 401, json: {} })
					: route.fulfill({ json: { count: 1234, products: [] } })
			);
			await page.route(`${PACKAGING_ENDPOINT}?*`, (route) =>
				route.request().headers()['authorization']
					? route.fulfill({ status: 401, json: {} })
					: route.fallback()
			);
			await page.route(TOKEN_ENDPOINT, (route) =>
				route.fulfill({ status: 400, json: { error: 'invalid_grant' } })
			);
			// The news load last and push the links down, which would make the press miss its link
			await page.route('**/tagline/web/main.json', (route) => route.fulfill({ json: {} }));
			await page.goto('/dashboard');
			await expect(page.getByText('1,234', { exact: true })).toHaveCount(3);
			await expect(page.locator('news-feed .no-news')).toBeVisible();
			expired = true;

			if (addHref) {
				await page.evaluate((href) => {
					const a = Object.assign(document.createElement('a'), { href, textContent: 'Product' });
					document.querySelector('h1')!.before(a);
				}, addHref);
			}
			await link.hover();
			const refresh = page.waitForResponse(TOKEN_ENDPOINT);
			await press();
			await refresh;
			await expect.poll(() => storedTokens(page)).toBeNull();
		}

		// The dashboard has no links to products, so the test adds one
		for (const [name, linkName, path, addHref] of [
			['your profile', /Your profile/, '/users/e2e-tester'],
			['a product', 'Product', `/products/${BARCODE}`, `/products/${BARCODE}`],
			['the edit form', 'Product', `/products/${BARCODE}/edit`, `/products/${BARCODE}/edit`]
		] as const) {
			test(`opens ${name} when the login expires while the link is pressed`, async ({ page }) => {
				const link = page.getByRole('link', { name: linkName, exact: true });
				await pressLinkWithExpiredLogin(page, link, addHref);
				await page.mouse.up();

				await expect(page).toHaveURL(new RegExp(`${path}$`));
				await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
			});
		}

		test('opens a link that is held down for longer than the redirect waits', async ({ page }) => {
			await page.clock.install();
			await pressLinkWithExpiredLogin(page, page.getByRole('link', { name: /Your profile/ }));
			await page.clock.runFor(2000);
			await page.mouse.up();

			await expect(page).toHaveURL(/\/users\/e2e-tester$/);
			await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
		});

		test('stays on the opened page after the redirect was due', async ({ page }) => {
			const logins = countRequests(page, 'GET', '/openid-connect/auth');
			await page.clock.install();
			await pressLinkWithExpiredLogin(page, page.getByRole('link', { name: /Your profile/ }));
			await page.mouse.up();
			await expect(page).toHaveURL(/\/users\/e2e-tester$/);
			await page.clock.runFor(2000);

			// Following another link takes long enough for a redirect to show up
			await page
				.getByRole('link', { name: /Open Food Facts/ })
				.first()
				.click();
			await expect(page).not.toHaveURL(/\/users\/e2e-tester$/);
			expect(logins.count).toBe(0);
		});

		test('goes to the login page when a touch on a link turns into a scroll', async ({
			page,
			browserName
		}) => {
			const link = page.getByRole('link', { name: /Your profile/ });
			const touch = (type: string) =>
				link.evaluate((element, type) => {
					element.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch' }));
				}, type);

			if (browserName === 'chromium') {
				const cdp = await page.context().newCDPSession(page);
				let start = { x: 0, y: 0 };
				await pressLinkWithExpiredLogin(page, link, undefined, async () => {
					const { x, y, width, height } = (await link.boundingBox())!;
					start = { x: x + width / 2, y: y + height / 2 };
					await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
				});
				// The finger stays down, so only the start of the scroll can end the press
				for (const moved of [30, 60, 90]) {
					const touchPoints = [{ x: start.x, y: start.y - moved }];
					await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints });
				}
			} else {
				// Playwright cannot scroll by touch here, so send the events that such a scroll causes
				await pressLinkWithExpiredLogin(page, link, undefined, async () => {
					await touch('pointerdown');
					await link.dispatchEvent('touchstart');
				});
				await touch('pointercancel');
			}

			await expect(page).toHaveURL(/\/openid-connect\/auth\?/);
		});

		test('opens a link with Enter when the login ends at that moment', async ({ page }) => {
			const redirects = countRequests(page, 'GET', '/oauth/login');
			await page.clock.install();
			await loginAs(page);
			await page.route('**/api/v1/**', (route) => route.abort());
			await page.route(DASHBOARD_API, (route) =>
				route.fulfill({ json: { count: 1234, products: [] } })
			);
			await page.goto('/dashboard');
			await expect(page.getByText('1,234', { exact: true })).toHaveCount(3);
			// Another tab logs out after the key press, but before the navigation has started
			await page.evaluate(() => {
				const key = 'userAuthTokens';
				const logout = () => {
					localStorage.setItem(key, 'null');
					dispatchEvent(new StorageEvent('storage', { key, newValue: 'null' }));
				};
				addEventListener('click', logout, { once: true });
			});
			const PROFILE_API = /\/contributors\/e2e-tester/;
			// Keep the navigation waiting for the profile, so that a redirect would overtake it
			let showProfile = () => {};
			const held = new Promise<void>((resolve) => (showProfile = resolve));
			await page.route(PROFILE_API, async (route) => {
				await held;
				await route.fulfill({ json: { count: 1234, products: [] } });
			});

			const profile = page.waitForRequest(PROFILE_API);
			await page.getByRole('link', { name: /Your profile/ }).focus();
			await page.keyboard.press('Enter');
			await profile;
			expect(await storedTokens(page)).toBeNull();
			// Guards the delay that the click sets: without it, the redirect is due before this timer
			await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
			expect(redirects.count).toBe(0);
			// Guards the check for a started navigation (`navigating.to`): without it, the redirect is due
			// after 500 ms, while the profile still loads
			await page.clock.runFor(2000);
			expect(redirects.count).toBe(0);
			showProfile();

			await expect(page).toHaveURL(/\/users\/e2e-tester$/);
			await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
			expect(redirects.count).toBe(0);
		});

		test('goes to the login page when the pressed link is not followed', async ({ page }) => {
			await pressLinkWithExpiredLogin(page, page.getByRole('link', { name: /Your profile/ }));
			await page.mouse.move(0, 0);
			await page.mouse.up();

			await expect(page).toHaveURL(/\/openid-connect\/auth\?/);
		});

		test('sends a logged-out visitor to the login page', async ({ page }) => {
			await page.goto('/dashboard', { waitUntil: 'commit' });
			await expect(page).toHaveURL(/\/openid-connect\/auth\?/);
		});

		for (const [name, act] of [
			['when another tab logs out', async () => {}],
			['when another tab logs out after a click on the page', (greeting) => greeting.click()],
			[
				'when another tab logs out after a context menu opened',
				async (greeting) => {
					await greeting.hover();
					// On macOS, for example, the menu opens on the press, and the page gets no `pointerup`
					await greeting.page().mouse.down({ button: 'right' });
					await greeting.dispatchEvent('contextmenu');
				}
			]
		] as [string, (greeting: Locator) => Promise<void>][]) {
			test(`goes to the login page ${name}`, async ({ page }) => {
				await loginAs(page);
				await page.route('**/api/v1/**', (route) => route.abort());
				await page.route(DASHBOARD_API, (route) =>
					route.fulfill({ json: { count: 1234, products: [] } })
				);
				await page.goto('/dashboard');
				const greeting = page.getByRole('heading', { level: 1 });
				await expect(greeting).toContainText('e2e-tester');
				await act(greeting);

				const otherTab = await page.context().newPage();
				await blockExternalHosts(otherTab);
				await otherTab.goto('/loginrequired');
				await otherTab.evaluate(() => localStorage.setItem('userAuthTokens', 'null'));

				await expect(page).toHaveURL(/\/openid-connect\/auth\?/);
			});
		}

		test('can log in from each of two dashboards that went to the login page', async ({ page }) => {
			const otherTab = await page.context().newPage();
			for (const tab of [page, otherTab]) {
				await blockExternalHosts(tab);
				await tab.route('**/api/v1/**', (route) => route.abort());
				await tab.route(DASHBOARD_API, (route) =>
					route.fulfill({ json: { count: 1234, products: [] } })
				);
			}
			await loginWithExpiredToken(page, 'rejected');
			const login = (tab: Page) => tab.getByRole('link', { name: 'Log in', exact: true });

			// The second login starts while the first one is still waiting for the user
			for (const tab of [page, otherTab]) {
				await tab.goto('/dashboard', { waitUntil: 'commit' });
				await expect(login(tab)).toBeVisible();
			}

			for (const tab of [page, otherTab]) {
				await login(tab).click();
				await expect(tab).toHaveURL(/\/dashboard$/);
				await expect(tab.getByRole('heading', { level: 1 })).toContainText('e2e-tester');
			}
		});

		test('still opens a product when that finds the login expired', async ({ page }) => {
			await loginAs(page);
			await page.route('**/api/v1/**', (route) => route.abort());
			await page.route(DASHBOARD_API, (route) =>
				route.fulfill({ json: { count: 1234, products: [] } })
			);
			// Only the product request finds out that the login has ended
			await page.route(`${PACKAGING_ENDPOINT}?*`, (route) =>
				route.request().headers()['authorization']
					? route.fulfill({ status: 401, json: {} })
					: route.fallback()
			);
			await page.route(TOKEN_ENDPOINT, (route) =>
				route.fulfill({ status: 400, json: { error: 'invalid_grant' } })
			);
			await page.goto('/dashboard');
			await expect(page.getByText('1,234', { exact: true })).toHaveCount(3);

			// Searching for a barcode opens its product
			const refresh = page.waitForRequest(TOKEN_ENDPOINT);
			const search = page.getByLabel('Query or barcode').filter({ visible: true }).last();
			await search.fill(BARCODE);
			await search.press('Enter');
			await refresh;

			await expect(page).toHaveURL(PRODUCT_URL);
			await expect(
				page.getByRole('heading', { name: product.product_name, level: 1 })
			).toBeVisible();
			expect(await storedTokens(page)).toBeNull();
		});
	});
});

test.describe('logins in several tabs', () => {
	type Login = {
		tab: Page;
		state: string;
		challenge: string;
		exchanges: URLSearchParams[];
		destination: string;
	};

	/** What the app keeps for the logins that have not come back yet, by OAuth state. */
	const pendingLogins = (page: Page) =>
		page.evaluate(() =>
			Object.fromEntries(
				Object.entries(localStorage)
					.filter(([key]) => key.startsWith('login:'))
					.map(([key, value]) => [key.slice('login:'.length), JSON.parse(value)])
			)
		) as Promise<Record<string, { verifier: string; redirect: string }>>;

	const logInLink = (page: Page) => page.getByRole('link', { name: 'Log in', exact: true });
	const loginFailed = (page: Page) => page.getByText('Login Failed', { exact: true });

	/** Starts a login in a new tab, which then shows Keycloak's login page. */
	async function startLogin(context: BrowserContext, destination: string): Promise<Login> {
		const tab = await context.newPage();
		await blockExternalHosts(tab);
		await tab.route('**/current-user/permissions', (route) => route.fulfill({ json: {} }));
		const exchanges: URLSearchParams[] = [];
		tab.on('request', (request) => {
			if (new URL(request.url()).pathname.endsWith('/openid-connect/token')) {
				exchanges.push(new URLSearchParams(request.postData() ?? ''));
			}
		});
		await tab.goto(`/oauth/login?redirect=${destination}`, { waitUntil: 'commit' });
		await expect(logInLink(tab)).toBeVisible();
		const params = new URL(tab.url()).searchParams;
		return {
			tab,
			state: params.get('state')!,
			challenge: params.get('code_challenge')!,
			exchanges,
			destination
		};
	}

	/** Logs in, and checks that the tab used its own login and reached its own page. */
	async function finishLogin({ tab, state, exchanges, destination }: Login) {
		const { verifier } = (await pendingLogins(await openAppPage(tab)))[state];
		await logInLink(tab).click();

		await expect(tab).toHaveURL(new RegExp(`${destination}$`));
		expect(exchanges.map((form) => form.get('code_verifier'))).toEqual([verifier]);
	}

	/** The login page is on another origin, so read the app's storage from a page of the app. */
	async function openAppPage(tab: Page) {
		const open = tab
			.context()
			.pages()
			.find((page) => page.url().endsWith('/loginrequired'));
		if (open) return open;
		const page = await tab.context().newPage();
		await blockExternalHosts(page);
		await page.goto('/loginrequired');
		return page;
	}

	for (const [name, order] of [
		['the first', [0, 1]],
		['the second', [1, 0]]
	] as const) {
		test(`keep their own verifier and page when ${name} comes back first`, async ({ context }) => {
			const logins = [
				await startLogin(context, '/settings'),
				await startLogin(context, '/products/3017620422003')
			];
			const appPage = await openAppPage(logins[0].tab);

			expect(logins[0].state).not.toBe(logins[1].state);
			expect(logins[0].challenge).not.toBe(logins[1].challenge);
			const pending = await pendingLogins(appPage);
			expect(Object.keys(pending)).toHaveLength(2);
			for (const { state, challenge, destination } of logins) {
				expect(pending[state].redirect).toBe(destination);
				const { verifier } = pending[state];
				expect(createHash('sha256').update(verifier).digest('base64url')).toBe(challenge);
			}

			await finishLogin(logins[order[0]]);
			expect(Object.keys(await pendingLogins(appPage))).toEqual([logins[order[1]].state]);
			await finishLogin(logins[order[1]]);
			expect(await pendingLogins(appPage)).toEqual({});
		});
	}

	test('are not disturbed by a login that fails in another tab', async ({ context }) => {
		const failing = await startLogin(context, '/settings');
		const other = await startLogin(context, '/products/3017620422003');
		await failing.tab.route(TOKEN_ENDPOINT, (route) =>
			route.fulfill({ status: 400, json: { error: 'invalid_grant' } })
		);

		await logInLink(failing.tab).click();
		await expect(loginFailed(failing.tab)).toBeVisible();
		expect(failing.exchanges).toHaveLength(1);
		const appPage = await openAppPage(other.tab);
		expect(Object.keys(await pendingLogins(appPage))).toEqual([other.state]);
		expect(await storedTokens(appPage)).toBeNull();

		await finishLogin(other);
		expect(await pendingLogins(appPage)).toEqual({});
	});

	test('cannot be replayed', async ({ context }) => {
		const login = await startLogin(context, '/settings');
		const callback = (await logInLink(login.tab).getAttribute('href'))!;
		await finishLogin(login);
		const session = await storedTokens(login.tab);

		await login.tab.goto(callback);

		await expect(loginFailed(login.tab)).toBeVisible();
		expect(login.exchanges).toHaveLength(1);
		expect(await storedTokens(login.tab)).toEqual(session);
	});

	for (const [name, query] of [
		['an unknown', 'state=unknown&code=e2e'],
		['an empty', 'state=&code=e2e'],
		['a missing', 'code=e2e']
	]) {
		test(`are refused with ${name} state`, async ({ context }) => {
			const { tab, exchanges, state } = await startLogin(context, '/settings');

			await tab.goto(`/oauth/login/callback?${query}`);

			await expect(loginFailed(tab)).toBeVisible();
			expect(exchanges).toEqual([]);
			expect(await storedTokens(tab)).toBeNull();
			expect(Object.keys(await pendingLogins(tab))).toEqual([state]);
		});
	}
});
