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

	it.each([
		[
			'/world-en/facets/brands/nutella/2',
			'/world-en/facets/brands/nutella?page=2',
			'brands/nutella/2'
		],
		['/world-en/facets/brands/nutella/1', '/world-en/facets/brands/nutella', 'brands/nutella/1'],
		[
			'/world-en/facets/brands/nutella/2?page=3&page_size=20',
			'/world-en/facets/brands/nutella?page=2&page_size=20',
			'brands/nutella/2'
		],
		[
			'/world-en/facets/brands/nutella/1?page=3&page_size=20',
			'/world-en/facets/brands/nutella?page_size=20',
			'brands/nutella/1'
		],
		[
			'/world-en/facets/brands/nutella/2?page=abc',
			'/world-en/facets/brands/nutella?page=2',
			'brands/nutella/2'
		],
		[
			'/world-en/facets/brands/ferrero/categories/en:spreads/2',
			'/world-en/facets/brands/ferrero/categories/en%3Aspreads?page=2',
			'brands/ferrero/categories/en:spreads/2'
		]
	])('redirects page segment in %s to %s', async (rawUrl, location, path) => {
		const url = new URL(rawUrl, 'http://localhost');
		const params = { path };

		await expect(
			load({ fetch: vi.fn(), params, url } as unknown as Parameters<typeof load>[0])
		).rejects.toMatchObject({ status: 308, location });
	});

	it.each([
		[
			'/world-en/facets/brands/nutella/999999999999999999999999',
			'brands/nutella/999999999999999999999999'
		],
		['/world-en/facets/brands/nutella/0', 'brands/nutella/0']
	])('returns 404 without redirecting for invalid page segment %s', async (rawUrl, path) => {
		const url = new URL(rawUrl, 'http://localhost');
		const params = { path };

		await expect(
			load({ fetch: vi.fn(), params, url } as unknown as Parameters<typeof load>[0])
		).rejects.toMatchObject({ status: 404 });
	});
});
