import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
	vi.doUnmock('$app/env/public');
	vi.resetModules();
});

describe('canonical strategy dispatch', () => {
	it('uses Product Opener for facets and products without an explorer origin', async () => {
		vi.doMock('$app/env/public', () => ({
			ORIGIN: undefined,
			PUBLIC_OFF_BASE_URL: 'https://world.openfoodfacts.net',
			SEO_CANONICAL_TARGET: 'product-opener'
		}));
		const { facetSeo } = await import('./facet.js');
		const { productSeo } = await import('./product.js');
		const url = new URL('https://example.org/world-en/facets/categories');
		expect(facetSeo({ facet: 'categories' }, url).canonicalUrl).toBe(
			'https://world-en.openfoodfacts.net/facets/categories'
		);
		expect(productSeo({ code: '123', product_type: 'food' }, url, '123').canonicalUrl).toBe(
			'https://world-en.openfoodfacts.net/product/123'
		);
		expect(facetSeo({ facet: 'categories' }, url).alternates).toBeUndefined();
	});

	it.each([undefined, 'http://example.org'])(
		'rejects invalid explorer origin %s',
		async (origin) => {
			vi.doMock('$app/env/public', () => ({
				ORIGIN: origin,
				PUBLIC_OFF_BASE_URL: '',
				SEO_CANONICAL_TARGET: 'explorer'
			}));
			const { facetSeo } = await import('./facet.js');
			expect(() =>
				facetSeo({ facet: 'brands' }, new URL('https://example.org/world-en/facets/brands'))
			).toThrow('ORIGIN must be the public HTTPS origin');
		}
	);
});
