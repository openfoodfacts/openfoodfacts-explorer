import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Unsigned JWT: the app only decodes the claims, it never verifies the signature. */
const fakeJwt = (claims: object) => `${base64url({ alg: 'none' })}.${base64url(claims)}.signature`;

/** Reads a recorded API response, so assertions follow the data instead of repeating it. */
export function loadFixture(name: string) {
	const url = new URL(`./fixtures/${name}.json`, import.meta.url);
	return JSON.parse(readFileSync(url, 'utf8'));
}

/** Decodes a multipart/form-data body (text fields only) into a name -> value record. */
export function parseMultipart(body: string, contentType: string): Record<string, string> {
	const boundary = /boundary=(.+)$/.exec(contentType)?.[1];
	if (!boundary) throw new Error(`Not a multipart body: ${contentType}`);

	const fields: Record<string, string> = {};
	for (const part of body.split(`--${boundary}`)) {
		const match = /name="([^"]+)"\r?\n\r?\n([\s\S]*?)\r?\n?$/.exec(part);
		if (match) fields[match[1]] = match[2];
	}
	return fields;
}

const fakeTokens = (username: string, expiresIn: number, refreshToken: string) => ({
	// The unique `jti` makes each login a new value, which other tabs are only then told about
	access_token: fakeJwt({ exp: Math.floor(Date.now() / 1000) + expiresIn, jti: randomUUID() }),
	refresh_token: refreshToken,
	id_token: fakeJwt({ preferred_username: username, email: `${username}@example.com` }),
	expires_in: 3600,
	refresh_expires_in: 3600,
	token_type: 'Bearer'
});

/** Seeds the same localStorage entry the app writes after a real Keycloak login. */
export async function loginAs(page: Page, username = 'e2e-tester') {
	await page.addInitScript(
		(value) => localStorage.setItem('userAuthTokens', JSON.stringify(value)),
		fakeTokens(username, 3600, 'e2e-accepted-refresh-token')
	);
}

/**
 * Seeds a login whose access token has expired. The mock server's token endpoint accepts the
 * refresh token, or refuses it with `invalid_grant` when `refresh` is 'rejected'.
 * Seeds once per tab, so a reload keeps whatever the app stored in the meantime.
 */
export async function loginWithExpiredToken(page: Page, refresh: 'accepted' | 'rejected') {
	await page.addInitScript(
		(value) => {
			if (sessionStorage.getItem('e2eSeeded')) return;
			sessionStorage.setItem('e2eSeeded', 'true');
			localStorage.setItem('userAuthTokens', JSON.stringify(value));
		},
		fakeTokens('e2e-tester', -3600, `e2e-${refresh}-refresh-token`)
	);
}

/** Reads the tokens the app has stored, or null when it is logged out. */
export function storedTokens(page: Page) {
	return page.evaluate(() => JSON.parse(localStorage.getItem('userAuthTokens') ?? 'null'));
}

/**
 * Keeps a test offline: anything aimed at the real Open Food Facts hosts is blocked, and the
 * taxonomies the edit form loads from the static host are replaced by an empty set.
 * Routes registered later win, so the taxonomy stub overrides the catch-all block.
 */
export async function blockExternalHosts(page: Page) {
	await page.route(/^https:\/\/[^/]*openfoodfacts\.(org|net)\//, (route) => route.abort());
	// The app-store badges must load: <mobile-badges> retries a failed one forever, so the page
	// would never become idle
	await page.route(/^https:\/\/(play\.google\.com|fdroid\.gitlab\.io)\//, (route) =>
		route.fulfill({
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'
		})
	);
	await page.route('https://static.openfoodfacts.org/data/taxonomies/*.json', (route) =>
		route.fulfill({ json: {} })
	);
}
