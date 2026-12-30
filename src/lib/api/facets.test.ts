import { describe, expect, it, vi } from 'vitest';
import {
	FacetHttpError,
	getFacet,
	getFacetForPairs,
	getFacetList,
	getFacetPairs,
	getFacetPairsPath,
	getFacetValue,
	getProductsForFacetFilter,
	getTagKnowledgePanels
} from './facets';

describe('getFacetPairs', () => {
	it('returns one pair for a single facet page', () => {
		expect(getFacetPairs('brands/ferrero')).toEqual([{ facet: 'brands', value: 'ferrero' }]);
	});

	it('returns a pair for each facet and value in the path', () => {
		expect(getFacetPairs('brands/ferrero/categories/en:spreads/labels/en:organic')).toEqual([
			{ facet: 'brands', value: 'ferrero' },
			{ facet: 'categories', value: 'en:spreads' },
			{ facet: 'labels', value: 'en:organic' }
		]);
	});

	it.each([
		['an empty path', ''],
		['a facet without a value', 'brands/ferrero/categories'],
		['an empty part', 'brands/ferrero/categories//labels/en:organic'],
		['a trailing slash', 'brands/ferrero/categories/en:spreads/'],
		['a repeated facet', 'brands/ferrero/brands/nutella']
	])('rejects %s', (_, path) => {
		expect(getFacetPairs(path)).toBeNull();
	});
});

describe('getFacetList', () => {
	it('lists a facet for all products', () => {
		expect(getFacetList('brands')).toEqual({ pairs: [], listFacet: 'brands' });
	});

	it('lists a facet for the products of one value', () => {
		expect(getFacetList('brands/ferrero/categories')).toEqual({
			pairs: [{ facet: 'brands', value: 'ferrero' }],
			listFacet: 'categories'
		});
	});

	it('lists a facet for the products of several values', () => {
		expect(getFacetList('brands/ferrero/labels/en:organic/categories')).toEqual({
			pairs: [
				{ facet: 'brands', value: 'ferrero' },
				{ facet: 'labels', value: 'en:organic' }
			],
			listFacet: 'categories'
		});
	});

	it.each([
		['an empty path', ''],
		['an even path', 'brands/ferrero/categories/en:spreads'],
		['an empty part', 'brands/ferrero/labels//categories'],
		['a facet that is already filtered on', 'brands/ferrero/brands'],
		['a facet that is filtered on later in the path', 'brands/ferrero/labels/en:organic/labels']
	])('rejects %s', (_, path) => {
		expect(getFacetList(path)).toBeNull();
	});
});

describe('getFacetForPairs', () => {
	it('requests the facet list of the pairs from Product Opener', async () => {
		const fetch = vi.fn(async (..._: [RequestInfo | URL, RequestInit?]) =>
			Response.json({ count: 1, tags: [] })
		);
		const list = {
			pairs: [
				{ facet: 'brands', value: 'ferrero' },
				{ facet: 'labels', value: 'en:organic' }
			],
			listFacet: 'categories'
		};

		const result = await getFacetForPairs(fetch, list, { page: 2, pageSize: 10 });

		expect(result).toEqual({ count: 1, tags: [] });
		expect(String(fetch.mock.calls[0][0])).toMatch(
			/\/facets\/brands\/ferrero\/labels\/en%3Aorganic\/categories\.json\?page=2&page_size=10$/
		);
	});

	it('throws when Product Opener fails', async () => {
		const fetch = vi.fn(async () => new Response('', { status: 503 }));
		const list = { pairs: [{ facet: 'brands', value: 'ferrero' }], listFacet: 'categories' };

		await expect(getFacetForPairs(fetch, list, { page: 1, pageSize: 50 })).rejects.toThrow(
			'HTTP 503'
		);
	});
});

describe('getFacetPairsPath', () => {
	it('builds the page path from the pairs', () => {
		expect(
			getFacetPairsPath([
				{ facet: 'brands', value: 'ferrero' },
				{ facet: 'categories', value: 'en:spreads' }
			])
		).toBe('/facets/brands/ferrero/categories/en%3Aspreads');
	});

	it('encodes values that would break the path', () => {
		expect(getFacetPairsPath([{ facet: 'brands', value: 'ferrero#special' }])).toBe(
			'/facets/brands/ferrero%23special'
		);
	});
});

describe('getProductsForFacetFilter', () => {
	const sortOf = async (sortBy?: 'popularity') => {
		const fetch = vi.fn(async () => Response.json({ products: [], count: 0 }));
		await getProductsForFacetFilter(
			fetch,
			{ brands_tags: 'ferrero', categories_tags: 'en:spreads' },
			{ page: 1, pageSize: 10, sortBy }
		);
		const input = (fetch.mock.calls as unknown[][])[0][0];
		const url = new URL(input instanceof Request ? input.url : String(input));
		return url.searchParams.get('sort_by');
	};

	it('sorts by last modified date when no sort is chosen', async () => {
		expect(await sortOf()).toBe('last_modified_t');
	});

	it('keeps the chosen sort', async () => {
		expect(await sortOf('popularity')).toBe('popularity');
	});
});

describe('getTagKnowledgePanels', () => {
	const call = async (facet: string, value: string) => {
		const panels = { root: { elements: [] } };
		const fetch = vi.fn(async () => Response.json({ tag: { knowledge_panels: panels } }));
		const result = await getTagKnowledgePanels(fetch, facet, value, 'fr');
		const input = (fetch.mock.calls[0] as unknown[])[0];
		return { url: new URL(input instanceof Request ? input.url : String(input)), result, panels };
	};

	it('requests the tag panels with the server tag type and returns them', async () => {
		const { url, result, panels } = await call('nova-groups', 'unknown');
		expect(url.pathname).toBe('/api/v3/tag/nova_groups/unknown');
		expect(url.searchParams.get('lc')).toBe('fr');
		expect(url.searchParams.get('activate_knowledge_panel_nova_unknown')).toBe('1');
		expect(result).toEqual(panels);
	});

	it('maps packager codes to emb_codes', async () => {
		const { url } = await call('packager-codes', 'de-ni-33333-eg');
		expect(url.pathname).toBe('/api/v3/tag/emb_codes/de-ni-33333-eg');
	});

	it('returns no panels when the tag has none', async () => {
		const fetch = vi.fn(async () => Response.json({ tag: { tagid: 'en:4' } }));
		expect(await getTagKnowledgePanels(fetch, 'nova-groups', '4', 'en')).toEqual({});
	});
});

describe('FacetHttpError', () => {
	it('throws FacetHttpError with status from getFacet on non-OK response', async () => {
		const fetch = vi.fn(async () => new Response('', { status: 404 }));
		await expect(getFacet(fetch, 'notafacet')).rejects.toMatchObject({
			name: 'FacetHttpError',
			status: 404
		});
	});

	it('throws FacetHttpError with status from getFacetValue on non-OK response', async () => {
		const fetch = vi.fn(async () => new Response('', { status: 404 }));
		await expect(getFacetValue(fetch, 'brands', 'missing-brand', {})).rejects.toBeInstanceOf(
			FacetHttpError
		);
	});

	it('throws FacetHttpError with status from getFacetForPairs on non-OK response', async () => {
		const fetch = vi.fn(async () => new Response('', { status: 404 }));
		const list = { pairs: [{ facet: 'brands', value: 'ferrero' }], listFacet: 'unknown' };
		await expect(getFacetForPairs(fetch, list, { page: 1, pageSize: 50 })).rejects.toMatchObject({
			name: 'FacetHttpError',
			status: 404
		});
	});
});
