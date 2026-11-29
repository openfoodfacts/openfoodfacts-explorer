import { describe, expect, it, vi } from 'vitest';
import { queryFacetCounts } from '#lib/server/query-facets.js';
import { load } from './+page.server';

vi.mock('$app/env/public', async (importOriginal) => {
	const original = await importOriginal<typeof import('$app/env/public')>();
	return { ...original, PUBLIC_QUERY_BASE_URL: 'https://query.example' };
});

vi.mock('#lib/server/query-facets.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/server/query-facets.js')>();
	return { ...original, queryFacetCounts: vi.fn() };
});

function callLoad() {
	const url = new URL('http://localhost/facets/brands/ferrero/categories');
	const params = { facet: 'brands', value: 'ferrero', path: 'categories' };
	return load({ fetch: vi.fn(), params, url } as unknown as Parameters<typeof load>[0]);
}

describe('drilldown page server load', () => {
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
});
