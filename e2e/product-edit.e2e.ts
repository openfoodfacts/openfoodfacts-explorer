import { expect, test, type Page, type Route } from '@playwright/test';
import {
	blockExternalHosts,
	loadFixture,
	loginAs,
	loginWithExpiredToken,
	parseMultipart,
	storedTokens
} from './helpers';

const BARCODE = '3017620422003';
const product = loadFixture('product-rich').product;
const EDIT_URL = `/products/${BARCODE}/edit`;
// Endpoint the SDK posts to when saving (see addOrEditProductV2 in @openfoodfacts/openfoodfacts-nodejs)
const SAVE_ENDPOINT = '**/cgi/product_jqm2.pl';
const DELETE_ENDPOINT = '**/cgi/product.pl';

/** Answers the save request and resolves with what the app sent. */
function interceptSave(page: Page, respond: (route: Route) => Promise<void>) {
	return new Promise<{ body: string; headers: Record<string, string> }>((resolve) => {
		void page.route(SAVE_ENDPOINT, async (route) => {
			const request = route.request();
			resolve({ body: request.postData() ?? '', headers: request.headers() });
			await respond(route);
		});
	});
}

/** The form sections are accordions that start collapsed on small screens. */
async function quantityField(page: Page) {
	const quantity = page.locator('#quantity');
	// DaisyUI draws the accordion's checkbox over its title, so toggle the checkbox itself. Opening
	// an accordion that is already open does nothing
	await page.locator('.collapse', { has: quantity }).locator('> input[type="checkbox"]').check();
	return quantity;
}

test.describe('edit product', () => {
	test('redirects visitors who are not logged in', async ({ page }) => {
		await blockExternalHosts(page);
		await page.goto(EDIT_URL);
		await expect(page).toHaveURL(/loginrequired/);
	});

	test('sends the edited fields when saving', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);

		await page.goto(EDIT_URL);
		await expect(page.getByRole('heading', { name: 'Edit product', level: 1 })).toBeVisible();

		// Edit one field and leave the rest untouched
		const quantity = await quantityField(page);
		await expect(quantity).toHaveValue(product.quantity);
		await quantity.fill('500 g');

		await page.getByRole('button', { name: /save/i }).click();

		const { body, headers } = await saved;
		const form = parseMultipart(body, headers['content-type']);
		expect(form.code).toBe(BARCODE);
		expect(form.quantity).toBe('500 g');
		// Existing data must be sent back unchanged, not blanked
		expect(form.product_name_en).toBe(product.product_name_en);

		// A successful save returns to the product page
		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
	});

	test('keeps the user on the form when saving fails', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ status: 500, json: { status: 0, status_verbose: 'error' } })
		);

		await page.goto(EDIT_URL);
		const quantity = await quantityField(page);
		await quantity.fill('500 g');
		await page.getByRole('button', { name: /save/i }).click();
		await saved;
		// The request being sent does not mean the app has handled the 500 yet: wait for the error toast
		await expect(
			page.getByRole('alert').filter({ hasText: 'Failed to save product' })
		).toBeVisible();

		// Still on the edit page, with the user's input intact
		await expect(page).toHaveURL(new RegExp(`${EDIT_URL}$`));
		await expect(quantity).toHaveValue('500 g');
	});

	test('shows an error when the API answers 200 but refuses the edit', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const saved = interceptSave(page, (route) =>
			route.fulfill({ json: { status: 0, status_verbose: 'Edit against edit rules' } })
		);

		await page.goto(EDIT_URL);
		const quantity = await quantityField(page);
		await quantity.fill('500 g');
		await page.getByRole('button', { name: /save/i }).click();
		await saved;

		await expect(
			page.getByRole('alert').filter({ hasText: 'Failed to save product' })
		).toBeVisible();
		await expect(page.getByRole('alert').filter({ hasText: /success/ })).toHaveCount(0);
		await expect(page).toHaveURL(new RegExp(`${EDIT_URL}$`));
		await expect(quantity).toHaveValue('500 g');
	});

	test('keeps the form and sends nothing when Keycloak is down', async ({ page }) => {
		await loginWithExpiredToken(page, 'accepted');
		await blockExternalHosts(page);
		await page.route('**/openid-connect/token', (route) => route.abort());
		const saves: string[] = [];
		await page.route(SAVE_ENDPOINT, async (route) => {
			saves.push(route.request().url());
			await route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } });
		});

		await page.goto(EDIT_URL);
		const quantity = await quantityField(page);
		await quantity.fill('500 g');
		const refresh = page.waitForRequest('**/openid-connect/token');
		await page.getByRole('button', { name: /save/i }).click();
		await refresh;

		// The login may still be valid, so the message must not say that it has ended
		await expect(
			page.getByRole('alert').filter({ hasText: 'Failed to save product' })
		).toBeVisible();
		await expect(page.getByRole('alert').filter({ hasText: 'no longer logged in' })).toHaveCount(0);
		expect(saves).toEqual([]);
		expect(await storedTokens(page)).not.toBeNull();
		await expect(page).toHaveURL(new RegExp(`${EDIT_URL}$`));
		await expect(quantity).toHaveValue('500 g');
	});

	test('resends the whole form once after the API answered 401', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		const refreshes: string[] = [];
		page.on('request', (request) => {
			if (request.url().endsWith('/openid-connect/token')) refreshes.push(request.method());
		});
		const saves: { form: Record<string, string>; token: string }[] = [];
		await page.route(SAVE_ENDPOINT, async (route) => {
			const { authorization, 'content-type': type } = route.request().headers();
			const form = parseMultipart(route.request().postData() ?? '', type);
			saves.push({ form, token: authorization });
			await (saves.length === 1
				? route.fulfill({ status: 401, json: { status: 0 } })
				: route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } }));
		});

		await page.goto(EDIT_URL);
		const oldToken = `Bearer ${(await storedTokens(page)).access_token}`;
		await (await quantityField(page)).fill('500 g');
		await page.getByRole('button', { name: /save/i }).click();

		await expect(page.getByRole('alert').filter({ hasText: 'saved successfully' })).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`/products/${BARCODE}$`));
		expect(saves).toHaveLength(2);
		const [first, second] = saves;
		expect(first.form).toMatchObject({
			code: BARCODE,
			quantity: '500 g',
			product_name_en: product.product_name_en
		});
		expect(second.form).toEqual(first.form);
		expect(refreshes).toEqual(['POST']);
		expect(first.token).toBe(oldToken);
		expect(second.token).toMatch(/^Bearer ./);
		expect(second.token).not.toBe(oldToken);
	});

	test('shows an error when only the packaging is refused', async ({ page }) => {
		await loginAs(page);
		await blockExternalHosts(page);
		await page.route(SAVE_ENDPOINT, (route) =>
			route.fulfill({ json: { status: 1, status_verbose: 'fields saved' } })
		);
		await page.route(`**/api/v3/product/${BARCODE}`, (route) =>
			route.request().method() === 'PATCH'
				? route.fulfill({ status: 403, json: { status: 'failure' } })
				: route.fallback()
		);

		await page.goto(EDIT_URL);
		await page.getByRole('button', { name: /save/i }).click();

		await expect(
			page.getByRole('alert').filter({ hasText: 'Failed to save product' })
		).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`${EDIT_URL}$`));
	});

	test.describe('moderator tools', () => {
		const REASON = 'Duplicate of another product';
		const NEW_BARCODE = '3017620422010';
		const PERMISSIONS = '**/current-user/permissions';
		const IMAGES_ENDPOINT = '**/cgi/product_image_move.pl';

		/** Opens the edit form as a moderator. `rights.moderator` is what the API answers from then on. */
		async function openModeratorTools(page: Page) {
			const rights = { moderator: true };
			// Logged-in visitors also load the folksonomy tags, which the mock server does not know
			await page.context().route(/\/(keys|product\/\d+)$/, (route) => route.fulfill({ json: [] }));
			await page.context().route(PERMISSIONS, (route) =>
				route.fulfill({
					json: { status: 'success', user: { admin: 0, moderator: rights.moderator ? 1 : 0 } }
				})
			);
			await loginAs(page);
			await blockExternalHosts(page);
			// The recorded product has no uploaded photos to manage
			const images = { 7: { uploaded_t: 1, uploader: 'e2e', sizes: {} } };
			await page.route(`**/api/v3/product/${BARCODE}?*`, (route) =>
				route.fulfill({ json: { status: 'success', product: { ...product, images } } })
			);

			await page.goto(EDIT_URL);
			const tools = page.locator('#moderator-tools');
			await tools.locator('> input[type="checkbox"]').check();
			const reason = tools.getByLabel('Reason for removal');
			const newBarcode = tools.getByLabel('New barcode');
			await reason.fill(REASON);
			await newBarcode.fill(NEW_BARCODE);
			return {
				rights,
				tools,
				correctBarcode: () =>
					tools.getByRole('button', { name: 'Correct Barcode', exact: true }).click(),
				deleteProduct: async () => {
					await tools.getByRole('checkbox', { name: /sure that you want to delete/ }).check();
					await tools.getByRole('button', { name: 'Delete the product page' }).click();
					await page.locator('#confirm-barcode-input').fill(BARCODE);
					// The edit form is wider than a phone, where Playwright then misplaces clicks in a dialog
					await page.getByRole('button', { name: 'Permanently Delete' }).press('Enter');
				},
				moveImage: async () => {
					await tools.getByRole('button', { name: 'Select image 7' }).click();
					await tools.getByLabel('Destination Barcode').fill(NEW_BARCODE);
					await tools.getByRole('button', { name: 'Move the images to another product' }).click();
				},
				deleteImage: async () => {
					await tools.getByRole('button', { name: 'Delete', exact: true }).click();
					await tools.getByRole('button', { name: 'Select image 7' }).click();
					await tools.getByRole('checkbox', { name: /permanently delete these images/ }).check();
					await tools.getByRole('button', { name: 'Delete the selected image(s)' }).click();
				},
				async expectInput() {
					await expect(reason).toHaveValue(REASON);
					await expect(newBarcode).toHaveValue(NEW_BARCODE);
				}
			};
		}

		/** Logs in from another tab, and waits until this tab knows what the new user may do. */
		async function logInFromAnotherTab(page: Page, username?: string) {
			const answered = page.waitForResponse(PERMISSIONS);
			const otherTab = await page.context().newPage();
			await blockExternalHosts(otherTab);
			await loginAs(otherTab, username);
			await otherTab.goto('/loginrequired');
			await (await answered).finished();
			await otherTab.close();
		}

		const refuseLogin = (page: Page) =>
			page.route('**/openid-connect/token', (route) =>
				route.fulfill({ status: 400, json: { error: 'invalid_grant' } })
			);

		const alert = (page: Page, hasText: string | RegExp) =>
			page.getByRole('alert').filter({ hasText });

		/** The two writes: where they go, what a retry must send, and what the user reads. */
		const ACTIONS = [
			{
				action: 'correctBarcode',
				endpoint: SAVE_ENDPOINT,
				sent: { code: BARCODE, new_code: NEW_BARCODE },
				succeeded: 'Barcode corrected successfully',
				failed: 'Failed to correct barcode',
				accepted: { status: 1, status_verbose: 'fields saved' },
				refusals: [
					[200, { status: 0, status_verbose: 'no_permission: product_change_code' }],
					[403, {}]
				],
				page: `/products/${NEW_BARCODE}`
			},
			{
				action: 'deleteProduct',
				endpoint: DELETE_ENDPOINT,
				sent: { code: BARCODE, type: 'delete', comment: REASON },
				succeeded: 'Product deleted successfully',
				failed: 'Failed to delete product',
				accepted: {},
				refusals: [[403, {}]],
				page: '/world-en'
			}
		] as const;

		/** Answers a write, and returns the forms that were sent. */
		async function answerWrites(page: Page, endpoint: string, status: number, json = {}) {
			const forms: Record<string, string>[] = [];
			await page.route(endpoint, async (route) => {
				const request = route.request();
				forms.push(parseMultipart(request.postData() ?? '', request.headers()['content-type']));
				await route.fulfill({ status, json });
			});
			return forms;
		}

		for (const { action, endpoint, sent, succeeded, failed, ...answers } of ACTIONS) {
			test(`disappear with the login, and work after a new one: ${action}`, async ({ page }) => {
				const moderator = await openModeratorTools(page);
				await refuseLogin(page);
				const refused = await answerWrites(page, endpoint, 401);

				await moderator[action]();

				await expect(alert(page, 'no longer logged in')).toBeVisible();
				await expect(alert(page, /success/)).toHaveCount(0);
				expect(refused).toHaveLength(1);
				expect(await storedTokens(page)).toBeNull();
				await expect(moderator.tools).toHaveCount(0);
				await expect(page).toHaveURL(new RegExp(`${EDIT_URL}$`));

				await logInFromAnotherTab(page);
				await expect(moderator.tools).toBeVisible();
				await moderator.expectInput();
				const accepted = await answerWrites(page, endpoint, 200, answers.accepted);
				await moderator[action]();

				await expect(alert(page, succeeded)).toBeVisible();
				await expect(page).toHaveURL((url) => url.pathname.endsWith(answers.page));
				expect(accepted).toHaveLength(1);
				expect(accepted[0]).toMatchObject(sent);
			});

			test(`do not say that the login has ended when Keycloak is down: ${action}`, async ({
				page
			}) => {
				const moderator = await openModeratorTools(page);
				await page.route('**/openid-connect/token', (route) => route.abort());
				await answerWrites(page, endpoint, 401);

				await moderator[action]();

				await expect(alert(page, failed)).toBeVisible();
				await expect(alert(page, /success|no longer logged in/)).toHaveCount(0);
				expect(await storedTokens(page)).not.toBeNull();
				await moderator.expectInput();
			});

			for (const [status, json] of answers.refusals) {
				test(`show an error when the API refuses with a ${status}: ${action}`, async ({ page }) => {
					const moderator = await openModeratorTools(page);
					const refused = await answerWrites(page, endpoint, status, json);

					await moderator[action]();

					await expect(alert(page, failed)).toBeVisible();
					await expect(alert(page, /success|no longer logged in/)).toHaveCount(0);
					expect(refused).toHaveLength(1);
					await expect(page).toHaveURL(new RegExp(`${EDIT_URL}$`));
					await moderator.expectInput();
				});
			}
		}

		for (const [action, sent, succeeded, failed] of [
			['moveImage', { move_to_override: NEW_BARCODE }, 'Images moved', 'Failed to move images'],
			['deleteImage', { move_to_override: 'trash' }, 'Images deleted', 'Failed to delete images']
		] as const) {
			test(`show a success only when the API accepts it: ${action}`, async ({ page }) => {
				const moderator = await openModeratorTools(page);
				const refused = await answerWrites(page, IMAGES_ENDPOINT, 200, {
					status: 'status not ok',
					error: 'error - product does not exist'
				});

				await moderator[action]();

				await expect(alert(page, failed)).toBeVisible();
				await expect(alert(page, /success|Images (moved|deleted)/)).toHaveCount(0);
				expect(refused).toEqual([expect.objectContaining({ ...sent, code: BARCODE, imgids: '7' })]);

				await answerWrites(page, IMAGES_ENDPOINT, 200, { status: 'ok' });
				await moderator.tools
					.getByRole('button', { name: /^(Move the images|Delete the selected)/ })
					.click();

				await expect(alert(page, succeeded)).toBeVisible();
			});

			test(`ask for a login when it has expired: ${action}`, async ({ page }) => {
				const moderator = await openModeratorTools(page);
				await refuseLogin(page);
				const refused = await answerWrites(page, IMAGES_ENDPOINT, 401);

				await moderator[action]();

				await expect(alert(page, 'no longer logged in')).toBeVisible();
				await expect(alert(page, /success|Images (moved|deleted)|Failed/)).toHaveCount(0);
				expect(refused).toHaveLength(1);
				expect(await storedTokens(page)).toBeNull();
			});
		}

		test('are not shown to an ordinary user', async ({ page }) => {
			await page.route(PERMISSIONS, (route) =>
				route.fulfill({ json: { status: 'success', user: { admin: 0, moderator: 0 } } })
			);
			await loginAs(page);
			await blockExternalHosts(page);
			const answered = page.waitForResponse(PERMISSIONS);
			await page.goto(EDIT_URL);
			await (await answered).finished();
			await quantityField(page);

			await expect(page.locator('#moderator-tools')).toHaveCount(0);
			await expect(page.getByLabel('New barcode')).toHaveCount(0);
			await expect(page.getByLabel('Reason for removal')).toHaveCount(0);
		});

		test('disappear when an ordinary user logs in, and come back for a moderator', async ({
			page
		}) => {
			const moderator = await openModeratorTools(page);
			// The API answers 200 to a barcode correction that it refuses, so it must not be offered
			const writes = await answerWrites(page, SAVE_ENDPOINT, 200);

			moderator.rights.moderator = false;
			await logInFromAnotherTab(page, 'e2e-ordinary');
			await expect(moderator.tools).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Correct Barcode' })).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Permanently Delete' })).toHaveCount(0);
			await expect(alert(page, /success/)).toHaveCount(0);
			expect(writes).toEqual([]);

			moderator.rights.moderator = true;
			await logInFromAnotherTab(page, 'e2e-moderator');
			await expect(moderator.tools).toBeVisible();
			await moderator.expectInput();
		});

		test('follow the rights of the same user when the login is renewed', async ({ page }) => {
			const moderator = await openModeratorTools(page);

			moderator.rights.moderator = false;
			await logInFromAnotherTab(page);
			await expect(moderator.tools).toHaveCount(0);

			moderator.rights.moderator = true;
			await logInFromAnotherTab(page);
			await expect(moderator.tools).toBeVisible();
			await moderator.expectInput();
		});
	});
});
