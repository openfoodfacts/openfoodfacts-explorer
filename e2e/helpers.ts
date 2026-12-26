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

/** Seeds the same localStorage entry the app writes after a real Keycloak login. */
export async function loginAs(page: Page, username = 'e2e-tester') {
	const tokens = {
		access_token: fakeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 }),
		refresh_token: 'e2e-refresh-token',
		id_token: fakeJwt({ preferred_username: username, email: `${username}@example.com` }),
		expires_in: 3600,
		refresh_expires_in: 3600,
		token_type: 'Bearer'
	};
	await page.addInitScript(
		(value) => localStorage.setItem('userAuthTokens', JSON.stringify(value)),
		tokens
	);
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
