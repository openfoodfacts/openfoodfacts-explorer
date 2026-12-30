import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/api/facets.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api/facets.js')>();
	return {
		...actual,
		getFacetValue: vi.fn(),
		getProductsForFacetFilter: vi.fn(),
		getFacetKnowledgePanels: vi.fn(async () => ({ knowledge_panels: {} })),
		getTagKnowledgePanels: vi.fn(async () => ({}))
	};
});

import { FacetHttpError, getFacetValue } from '#lib/api/facets.js';
import { load } from './+page';

const baseEvent = () =>
	({
		fetch: vi.fn(),
		url: new URL('http://localhost/world-en/facets/brands/unknown'),
		data: {
			searchOptions: { page: 1, pageSize: 50 },
			queryProducts: null,
			mapValues: null,
			facetPairs: [{ facet: 'brands', value: 'unknown' }],
			facetFilter: { brands_tags: 'unknown' }
		}
	}) as unknown as Parameters<typeof load>[0];

describe('facet value page load', () => {
	it('returns 404 when Product Opener returns a tag list instead of products', async () => {
		vi.mocked(getFacetValue).mockResolvedValueOnce({ count: 5, tags: [] } as never);
		await expect(load(baseEvent())).rejects.toMatchObject({ status: 404 });
	});

	it('returns 404 when Product Opener returns zero products', async () => {
		vi.mocked(getFacetValue).mockResolvedValueOnce({
			products: [],
			count: 0,
			page: 1,
			page_count: 0,
			page_size: 50
		});
		await expect(load(baseEvent())).rejects.toMatchObject({ status: 404 });
	});

	it('returns 404 when getFacetValue throws FacetHttpError(404)', async () => {
		vi.mocked(getFacetValue).mockRejectedValueOnce(
			new FacetHttpError(404, 'Facet request failed: HTTP 404')
		);
		await expect(load(baseEvent())).rejects.toMatchObject({ status: 404 });
	});

	it('returns 500 when getFacetValue throws a non-404 error', async () => {
		vi.mocked(getFacetValue).mockRejectedValueOnce(
			new FacetHttpError(503, 'Facet request failed: HTTP 503')
		);
		await expect(load(baseEvent())).rejects.toMatchObject({ status: 500 });
	});
});
