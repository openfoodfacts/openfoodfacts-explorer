import { describe, expect, it, vi } from 'vitest';
import type { FacetResponse } from '@openfoodfacts/openfoodfacts-nodejs';
import { filterFacetTags, getPairNames, paginateFacetResults } from './facet-results';

describe('getPairNames', () => {
	it('uses the taxonomy name, and the value itself for facets without a taxonomy', async () => {
		const fetch = vi.fn(async () =>
			Response.json({ 'en:italy': { name: { en: 'Italy', fr: 'Italie' } } })
		);

		const pairs = [
			{ facet: 'brands', value: 'ferrero' },
			{ facet: 'countries', value: 'en:italy' }
		];
		const names = await getPairNames(fetch, pairs, 'fr');

		expect(names).toEqual(['ferrero', 'Italie']);
	});

	it('keeps the value when the taxonomy does not load', async () => {
		const fetch = vi.fn(async () => {
			throw new Error('Taxonomy is down');
		});

		const names = await getPairNames(fetch, [{ facet: 'labels', value: 'en:organic' }], 'en');

		expect(names).toEqual(['en:organic']);
	});
});

describe('filterFacetTags', () => {
	const results: FacetResponse = {
		count: 3,
		tags: [
			{ id: 'en:united-states', known: 1, name: 'United States', products: 100 },
			{ id: 'en:france', known: 1, name: 'France', products: 90 },
			{ id: 'en:united-kingdom', known: 1, name: 'United Kingdom', products: 80 }
		]
	};

	it('matches partial names case-insensitively and updates the count', () => {
		expect(filterFacetTags(results, 'UNITED')).toEqual({
			count: 2,
			tags: [
				{ id: 'en:united-states', known: 1, name: 'United States', products: 100 },
				{ id: 'en:united-kingdom', known: 1, name: 'United Kingdom', products: 80 }
			]
		});
	});

	it('returns all tags when the search is blank', () => {
		expect(filterFacetTags(results, '   ')).toBe(results);
	});

	it('returns an empty list when nothing matches', () => {
		expect(filterFacetTags(results, 'atlantis')).toEqual({ count: 0, tags: [] });
	});
});

describe('paginateFacetResults', () => {
	it('slices tags for the requested page while preserving the total count', () => {
		const results: FacetResponse = {
			count: 3,
			tags: [
				{ id: 'en:united-states', known: 1, name: 'United States', products: 100 },
				{ id: 'en:united-kingdom', known: 1, name: 'United Kingdom', products: 80 },
				{ id: 'en:united-arab-emirates', known: 1, name: 'United Arab Emirates', products: 20 }
			]
		};

		expect(paginateFacetResults(results, 2, 2)).toEqual({
			count: 3,
			tags: [
				{ id: 'en:united-arab-emirates', known: 1, name: 'United Arab Emirates', products: 20 }
			]
		});
	});
});
