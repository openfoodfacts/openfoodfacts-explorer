import { describe, expect, it } from 'vitest';
import { personalizeSearchResults } from './productScoring';
import type { UserPreference } from '#lib/stores/preferencesStore.js';

const pref = (attributeId: string, value: string): UserPreference => ({
	type: 'attribute',
	groupId: 'labels',
	attributeId,
	value
});

const product = (code: string, vegan: number, organic: number) => ({
	product: code,
	attributes: [
		{
			id: 'labels',
			attributes: [
				{ id: 'vegan', match: vegan, status: 'known' },
				{ id: 'organic', match: organic, status: 'known' }
			]
		}
	]
});

const ranked = (prefs: UserPreference[], ...products: ReturnType<typeof product>[]) =>
	personalizeSearchResults(products, prefs, true).map((result) => result.product.product);

describe('personalizeSearchResults', () => {
	it('ranks by the unrounded score', () => {
		const prefs = [pref('vegan', 'important'), pref('organic', 'important')];
		// 74.5 and 75 are both shown as 75
		expect(ranked(prefs, product('lower', 74, 75), product('higher', 75, 75))).toEqual([
			'higher',
			'lower'
		]);
	});

	it('puts products that do not match last, in their original order', () => {
		const prefs = [pref('vegan', 'mandatory'), pref('organic', 'important')];
		expect(
			ranked(
				prefs,
				product('mismatch-low', 0, 0),
				product('mismatch-high', 0, 100),
				product('match', 100, 0)
			)
		).toEqual(['match', 'mismatch-low', 'mismatch-high']);
	});
});
