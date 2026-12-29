import { describe, expect, it, vi } from 'vitest';
import { getPairNames } from './facet-results';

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
