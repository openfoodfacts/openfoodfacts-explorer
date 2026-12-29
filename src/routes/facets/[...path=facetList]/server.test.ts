import { describe, expect, it, vi } from 'vitest';
import { queryAllFacetValues, queryFacetCounts } from '#lib/server/query-facets.js';
import { load } from './+page.server';

vi.mock('$app/env/public', async (importOriginal) => {
	const original = await importOriginal<typeof import('$app/env/public')>();
	return { ...original, PUBLIC_QUERY_BASE_URL: 'https://query.example' };
});

vi.mock('#lib/server/query-facets.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/server/query-facets.js')>();
	return { ...original, queryAllFacetValues: vi.fn(), queryFacetCounts: vi.fn() };
});

function callLoad() {
	const url = new URL('http://localhost/facets/brands/ferrero/categories');
	const params = { path: 'brands/ferrero/categories' };
	return load({ fetch: vi.fn(), params, url } as unknown as Parameters<typeof load>[0]);
}

describe('facet list page server load', () => {
	it('passes the Query results to the page', async () => {
		const counts = { values: [{ _id: 'en:snacks', count: 31 }], count: 1 };
		vi.mocked(queryFacetCounts).mockResolvedValue(counts);

		const data = await callLoad();

		expect(data?.queryResults).toEqual(counts);
	});

	it('returns null Query results when Query fails, so the page uses Product Opener', async () => {
		vi.mocked(queryFacetCounts).mockRejectedValue(new Error('Query returned 503'));
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

		const data = await callLoad();

		expect(data?.queryResults).toBeNull();
		expect(consoleError).toHaveBeenCalled();
		consoleError.mockRestore();
	});

	it('redirects once when a value in the path has no language prefix', async () => {
		const fetch = vi.fn(async () =>
			Response.json({ canonical_tags: [{ tag: 'en:breakfast-cereals', exists_in_taxonomy: true }] })
		);
		const url = new URL('http://localhost/facets/categories/breakfast-cereals/brands?page_size=20');
		const params = { path: 'categories/breakfast-cereals/brands' };

		await expect(
			load({ fetch, params, url } as unknown as Parameters<typeof load>[0])
		).rejects.toMatchObject({
			status: 308,
			location: '/facets/categories/en%3Abreakfast-cereals/brands?page_size=20'
		});
	});

	it('returns trimmed country_search on the top-level countries facet', async () => {
		vi.mocked(queryFacetCounts).mockResolvedValue({ values: [], count: 0 });
		vi.mocked(queryAllFacetValues).mockResolvedValue([{ _id: 'en:united-states', count: 100 }]);
		const url = new URL('http://localhost/world-en/facets/countries?country_search=%20united%20');
		const params = { path: 'countries' };

		const data = await load({ fetch: vi.fn(), params, url } as unknown as Parameters<
			typeof load
		>[0]);

		expect(data?.countrySearch).toBe('united');
		expect(data?.mapValues).toEqual([{ _id: 'en:united-states', count: 100 }]);
	});

	it('ignores country_search on non-countries facets', async () => {
		vi.mocked(queryFacetCounts).mockResolvedValue({ values: [], count: 0 });
		const url = new URL('http://localhost/world-en/facets/brands?country_search=united');
		const params = { path: 'brands' };

		const data = await load({ fetch: vi.fn(), params, url } as unknown as Parameters<
			typeof load
		>[0]);

		expect(data?.countrySearch).toBe('');
	});
});
