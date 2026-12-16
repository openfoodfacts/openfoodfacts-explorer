import { describe, expect, it, vi } from 'vitest';
import { load } from './+page.server';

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
});
