import { afterEach, describe, expect, it, vi } from 'vitest';
import { queryFacetProducts } from '#lib/server/query-facet-products.js';
import { queryAllFacetValues } from '#lib/server/query-facets.js';
import { load } from './+page.server';

vi.mock('$app/env/public', async (importOriginal) => {
	const original = await importOriginal<typeof import('$app/env/public')>();
	return { ...original, PUBLIC_QUERY_BASE_URL: 'https://query.example' };
});

vi.mock('#lib/server/query-facet-products.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/server/query-facet-products.js')>();
	return { ...original, queryFacetProducts: vi.fn() };
});

vi.mock('#lib/server/query-facets.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/server/query-facets.js')>();
	return { ...original, queryAllFacetValues: vi.fn() };
});

function callCountryLoad() {
	const url = new URL('http://localhost/world-en/facets/countries/en%3Aunited-states');
	const params = { path: 'countries/en:united-states' };
	return load({ fetch: vi.fn(), params, url } as unknown as Parameters<typeof load>[0]);
}

describe('facet value page server load', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.clearAllMocks();
	});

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

	it('returns Query products and map values when Query succeeds', async () => {
		const products = { products: [], count: 12, page: 1, page_size: 50, page_count: 0 };
		const mapValues = [{ _id: 'en:united-states', count: 12 }];
		vi.mocked(queryFacetProducts).mockResolvedValue(products);
		vi.mocked(queryAllFacetValues).mockResolvedValue(mapValues);

		const data = await callCountryLoad();

		expect(data?.queryProducts).toEqual(products);
		expect(data?.mapValues).toEqual(mapValues);
	});

	it('returns null queryProducts when Query product fetch fails, preserving mapValues', async () => {
		const mapValues = [{ _id: 'en:united-states', count: 12 }];
		vi.mocked(queryFacetProducts).mockRejectedValue(new Error('Query returned 503'));
		vi.mocked(queryAllFacetValues).mockResolvedValue(mapValues);
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const data = await callCountryLoad();

		expect(data?.queryProducts).toBeNull();
		expect(data?.mapValues).toEqual(mapValues);
		expect(console.error).toHaveBeenCalledTimes(1);
	});

	it('returns null mapValues when Query map fetch fails, preserving queryProducts', async () => {
		const products = { products: [], count: 12, page: 1, page_size: 50, page_count: 0 };
		vi.mocked(queryFacetProducts).mockResolvedValue(products);
		vi.mocked(queryAllFacetValues).mockRejectedValue(new Error('Query returned 503'));
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const data = await callCountryLoad();

		expect(data?.queryProducts).toEqual(products);
		expect(data?.mapValues).toBeNull();
		expect(console.error).toHaveBeenCalledTimes(1);
	});

	it('returns null for both when both Query fetches fail', async () => {
		vi.mocked(queryFacetProducts).mockRejectedValue(new Error('Query products returned 503'));
		vi.mocked(queryAllFacetValues).mockRejectedValue(new Error('Query map returned 503'));
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const data = await callCountryLoad();

		expect(data?.queryProducts).toBeNull();
		expect(data?.mapValues).toBeNull();
		expect(console.error).toHaveBeenCalledTimes(2);
	});
});
