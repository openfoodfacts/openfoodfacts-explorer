import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/public', () => ({
	ORIGIN: 'https://explorer.example.org',
	PUBLIC_OFF_BASE_URL: 'https://world.openfoodfacts.net',
	SEO_CANONICAL_TARGET: 'explorer'
}));
import { facetExplorerCanonicalUrl, facetOpenerCanonicalUrl, facetSeo } from './facet.js';

describe('Product Opener facet canonicals', () => {
	it.each([
		['world', 'en', 'world-en'],
		['FR', 'fr', 'fr-fr'],
		['GB', 'en', 'uk-en']
	])('maps %s and %s to the %s subdomain', (country, language, subdomain) => {
		expect(facetOpenerCanonicalUrl({ facet: 'categories' }, { country, language })).toBe(
			`https://${subdomain}.openfoodfacts.net/facets/categories`
		);
	});

	it('includes the encoded value and the page after the first', () => {
		const location = { country: 'world', language: 'en' };
		const facet = { facet: 'categories', value: 'en:pizzas' };
		expect(facetOpenerCanonicalUrl(facet, location)).toBe(
			'https://world-en.openfoodfacts.net/facets/categories/en%3Apizzas'
		);
		expect(facetOpenerCanonicalUrl(facet, location, 1)).not.toContain('page=');
		expect(facetOpenerCanonicalUrl(facet, location, 3)).toContain('?page=3');
	});
});

describe('Explorer facet canonicals', () => {
	const url = new URL('https://preview.example.org/world-fr/facets/brands/nestle');

	it('uses the configured origin and keeps the location segment', () => {
		expect(facetExplorerCanonicalUrl({ facet: 'brands' }, url)).toBe(
			'https://explorer.example.org/world-fr/facets/brands'
		);
		expect(facetExplorerCanonicalUrl({ facet: 'brands', value: 'nestle' }, url, 2)).toBe(
			'https://explorer.example.org/world-fr/facets/brands/nestle?page=2'
		);
		expect(facetExplorerCanonicalUrl({ facet: 'categories', value: 'en:pizzas' }, url)).toBe(
			'https://explorer.example.org/world-fr/facets/categories/en:pizzas'
		);
	});

	it('uses the explorer target through facetSeo', () => {
		expect(facetSeo({ facet: 'brands', value: 'nestle' }, url).canonicalUrl).toBe(
			'https://explorer.example.org/world-fr/facets/brands/nestle'
		);
	});

	it('omits the canonical without a location segment', () => {
		expect(facetSeo({ facet: 'brands' }, new URL('https://example.org/facets/brands'))).toEqual({});
	});
});

describe('Explorer facet alternates', () => {
	it('lists each language for the request country and an English x-default', () => {
		const url = new URL('https://preview.example.org/ch-de/facets/categories?page=2');
		const { alternates = [] } = facetSeo({ facet: 'categories' }, url, 2);
		const byLang = Object.fromEntries(alternates.map(({ hreflang, href }) => [hreflang, href]));

		expect(byLang['fr-CH']).toBe('https://explorer.example.org/ch-fr/facets/categories?page=2');
		expect(byLang['de-CH']).toBe('https://explorer.example.org/ch-de/facets/categories?page=2');
		expect(byLang['x-default']).toBe('https://explorer.example.org/ch-en/facets/categories?page=2');
		expect(new Set(alternates.map(({ hreflang }) => hreflang)).size).toBe(alternates.length);
	});

	it('uses language-only codes for the world', () => {
		const url = new URL('https://preview.example.org/world-fr/facets/brands');
		const hreflangs = (facetSeo({ facet: 'brands' }, url).alternates ?? []).map((a) => a.hreflang);
		expect(hreflangs).toContain('fr');
		expect(hreflangs).not.toContain('kmr');
		expect(hreflangs.every((code) => code === 'x-default' || /^[a-z]{2}$/.test(code))).toBe(true);
	});
});
