import { describe, expect, it } from 'vitest';

import {
	getProPlatformUrl,
	OAUTH_LOGOUT_REDIRECT_URI,
	OAUTH_REDIRECT_URI,
	PRO_PLATFORM_URL
} from './const.js';

describe('OAuth callback URLs', () => {
	it('uses fixed callbacks regardless of the current location prefix', () => {
		for (const path of ['/world-en/search', '/fr-fr/products/123', '/']) {
			const url = new URL(path, 'https://beta.openfoodfacts.net');
			expect(OAUTH_REDIRECT_URI(url)).toBe('https://beta.openfoodfacts.net/oauth/login/callback');
			expect(OAUTH_LOGOUT_REDIRECT_URI(url)).toBe(
				'https://beta.openfoodfacts.net/oauth/logout/callback'
			);
		}
	});
});

describe('getProPlatformUrl', () => {
	it.each([
		['world', 'en', PRO_PLATFORM_URL],
		['world', 'fr', 'https://world-fr.pro.openfoodfacts.org/'],
		['BE', 'fr', 'https://be-fr.pro.openfoodfacts.org/'],
		['FR', 'fr', 'https://fr.pro.openfoodfacts.org/'],
		['ES', 'es', 'https://es.pro.openfoodfacts.org/'],
		['GB', 'en', 'https://uk-en.pro.openfoodfacts.org/'],
		['FR', 'fr-FR', 'https://fr.pro.openfoodfacts.org/']
	])('maps (%s, %s) to %s', (country, language, expected) => {
		expect(getProPlatformUrl(country, language)).toBe(expected);
	});

	it('falls back to world-en when invalid inputs are passed', () => {
		expect(getProPlatformUrl('bad country!', '123')).toBe(PRO_PLATFORM_URL);
	});
});
