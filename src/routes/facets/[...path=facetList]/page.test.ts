import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/api/facets.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api/facets.js')>();
	return {
		...actual,
		getFacet: vi.fn(),
		getFacetForPairs: vi.fn(),
		getFacetKnowledgePanels: vi.fn(async () => ({ knowledge_panels: {} }))
	};
});

import { FacetHttpError, getFacet, getFacetKnowledgePanels } from '#lib/api/facets.js';
import { load } from './+page';

describe('facet list page load', () => {
	it('returns 404 when getFacet throws FacetHttpError(404)', async () => {
		vi.mocked(getFacet).mockRejectedValueOnce(
			new FacetHttpError(404, 'Facet request failed: HTTP 404')
		);
		await expect(
			load({
				fetch: vi.fn(),
				url: new URL('http://localhost/world-en/facets/notafacet'),
				data: {
					list: { pairs: [], listFacet: 'notafacet' },
					page: 1,
					pageSize: 50,
					queryResults: null,
					mapValues: null
				}
			} as unknown as Parameters<typeof load>[0])
		).rejects.toMatchObject({ status: 404 });
	});

	it('falls back to empty knowledgePanels when knowledge panel fetch fails', async () => {
		vi.mocked(getFacet).mockResolvedValueOnce({ count: 1, tags: [] });
		vi.mocked(getFacetKnowledgePanels).mockRejectedValueOnce(new Error('timeout'));

		const result = (await load({
			fetch: vi.fn(),
			url: new URL('http://localhost/world-en/facets/brands'),
			data: {
				list: { pairs: [], listFacet: 'brands' },
				page: 1,
				pageSize: 50,
				queryResults: null,
				mapValues: null
			}
		} as unknown as Parameters<typeof load>[0])) as { knowledgePanels: Record<string, unknown> };

		expect(result.knowledgePanels).toEqual({});
	});
});
