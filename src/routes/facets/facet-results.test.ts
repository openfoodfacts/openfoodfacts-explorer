import { describe, expect, it, vi } from 'vitest';
import { getTaxo } from '#lib/api/taxonomy/api.js';
import { getPairNames } from './facet-results';

vi.mock('#lib/api/taxonomy/api.js', () => ({ getTaxo: vi.fn() }));

describe('getPairNames', () => {
	it('uses the taxonomy name, and the value itself for facets without a taxonomy', async () => {
		vi.mocked(getTaxo).mockResolvedValue({
			'en:italy': { name: { en: 'Italy', fr: 'Italie' } }
		} as unknown as Awaited<ReturnType<typeof getTaxo>>);

		const pairs = [
			{ facet: 'brands', value: 'ferrero' },
			{ facet: 'countries', value: 'en:italy' }
		];
		const names = await getPairNames(vi.fn(), pairs, 'fr');

		expect(names).toEqual(['ferrero', 'Italie']);
	});

	it('keeps the value when the taxonomy does not load', async () => {
		vi.mocked(getTaxo).mockRejectedValue(new Error('Taxonomy is down'));

		const names = await getPairNames(vi.fn(), [{ facet: 'labels', value: 'en:organic' }], 'en');

		expect(names).toEqual(['en:organic']);
	});
});
