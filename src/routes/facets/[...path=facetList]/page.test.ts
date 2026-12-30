import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FacetPair } from '#lib/api/facets.js';
import { load } from './+page';

vi.mock('#lib/api/facets.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/api/facets.js')>()),
	getFacet: vi.fn(async () => ({ count: 1, tags: [] })),
	getFacetForPairs: vi.fn(async () => ({ count: 1, tags: [] }))
}));

const fetchPanels = vi.fn<typeof fetch>();

async function callLoad(pairs: FacetPair[] = []) {
	const data = {
		list: { pairs, listFacet: 'categories' },
		page: 1,
		pageSize: 50,
		queryResults: null,
		mapValues: null
	};
	const url = new URL('http://localhost/world-en/facets/categories');
	const result = await load({ fetch: fetchPanels, url, data } as unknown as Parameters<
		typeof load
	>[0]);
	if (!result) throw new Error('load returned nothing');
	return result;
}

describe('facet list page load', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => vi.restoreAllMocks());

	it('passes the knowledge panels to the page', async () => {
		const panels = { HungerGames: { elements: [] } };
		fetchPanels.mockResolvedValue(Response.json({ knowledge_panels: panels }));

		expect((await callLoad()).knowledgePanels).toEqual(panels);
	});

	it('still loads the list when the knowledge panels fail', async () => {
		fetchPanels.mockRejectedValue(new Error('service down'));

		const result = await callLoad();

		expect(result.results.count).toBe(1);
		expect(result.knowledgePanels).toEqual({});
	});

	it('does not fetch knowledge panels for a nested list', async () => {
		const panels = { HungerGames: { elements: [] } };
		fetchPanels.mockResolvedValue(Response.json({ knowledge_panels: panels }));

		const result = await callLoad([{ facet: 'brands', value: 'ferrero' }]);

		expect(result.results.count).toBe(1);
		expect(result.knowledgePanels).toEqual({});
		expect(fetchPanels).not.toHaveBeenCalled();
	});
});
