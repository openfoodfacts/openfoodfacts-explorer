import { describe, expect, it } from 'vitest';
import { facetPageRedirect } from './facet-page-redirect.js';

describe('facet page redirects', () => {
	it.each([
		['/world-en/facets/brands/nutella/2', '/world-en/facets/brands/nutella?page=2'],
		['/world-en/facets/brands/nutella/2/', '/world-en/facets/brands/nutella?page=2'],
		[
			'/world-en/facets/brands/nutella/2?page=3&page_size=20',
			'/world-en/facets/brands/nutella?page=2&page_size=20'
		],
		['/world-en/facets/brands/nutella/1', '/world-en/facets/brands/nutella'],
		[
			'/world-en/facets/brands/nutella/1?page=3&page_size=20',
			'/world-en/facets/brands/nutella?page_size=20'
		],
		[
			'/world-en/facets/brands/ferrero/categories/en:spreads/2',
			'/world-en/facets/brands/ferrero/categories/en:spreads?page=2'
		]
	])('redirects %s to %s', (path, expected) => {
		expect(facetPageRedirect(new URL(path, 'https://example.com'))).toBe(expected);
	});

	it.each([
		'/world-en/facets/brands/1664',
		'/world-en/facets/entry-dates/2024',
		'/world-en/facets/codes/30176204',
		'/world-en/facets/brands',
		'/world-en/facets/2',
		'/world-en/facets/brands/ferrero/categories',
		'/world-en/facets/brands/nutella/999999999999999999999999',
		'/world-en/search/2'
	])('leaves %s unchanged', (path) => {
		expect(facetPageRedirect(new URL(path, 'https://example.com'))).toBeUndefined();
	});
});
