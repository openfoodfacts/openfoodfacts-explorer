import { describe, expect, it, vi } from 'vitest';
import { load } from './+page.server';

vi.mock('#lib/server/query-facet-products.js', () => ({
	queryFacetProducts: vi.fn()
}));

import { queryFacetProducts } from '#lib/server/query-facet-products.js';

describe('facet value page server load', () => {
	it('redirects once to the tag ids of every unprefixed value, keeping the location', async () => {
		const fetch = vi.fn(async (input: RequestInfo | URL) => {
			const url = new URL(input instanceof Request ? input.url : String(input));
			const value = url.searchParams.get('local_tags_list');
			return Response.json({ canonical_tags: [{ tag: `en:${value}`, exists_in_taxonomy: true }] });
		});
		const url = new URL('http://localhost/world-en/facets/categories/snacks/labels/organic?page=2');
		const params = { path: 'categories/snacks/labels/organic' };

		await expect(
			load({ fetch, params, url } as unknown as Parameters<typeof load>[0])
		).rejects.toMatchObject({
			status: 308,
			location: '/world-en/facets/categories/en%3Asnacks/labels/en%3Aorganic?page=2'
		});
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('returns 404 when Query returns zero matching products', async () => {
		vi.mocked(queryFacetProducts).mockResolvedValueOnce({
			products: [],
			count: 0,
			page: 1,
			page_count: 0,
			page_size: 50
		});
		const fetch = vi.fn(async () => Response.json({ canonical_tags: [] }));
		const url = new URL('http://localhost/world-en/facets/brands/does-not-exist');
		const params = { path: 'brands/does-not-exist' };

		await expect(
			load({ fetch, params, url } as unknown as Parameters<typeof load>[0])
		).rejects.toMatchObject({
			status: 404
		});
	});
});
