import { describe, expect, it } from 'vitest';
import type { AttributePreference } from '#lib/stores/preferencesStore.js';
import { getScoreTiles, SCORE_TILE_IDS } from './scoreTiles.js';
import { getVisibleAttributes } from './visibleAttributes.js';

const groups = [
	{
		id: 'environment',
		attributes: [{ id: 'ecoscore', status: 'known', match: 100 }]
	},
	{
		id: 'nutritional_quality',
		attributes: [
			{ id: 'nova', status: 'known', match: 0 },
			{ id: 'nutriscore', status: 'known', match: 0 },
			{ id: 'salt', status: 'known', match: 0 }
		]
	}
];

function pref(
	attributeId: string,
	value: string,
	groupId = 'nutritional_quality'
): AttributePreference {
	return { type: 'attribute', groupId, attributeId, value };
}

describe('product-page score visibility', () => {
	const tileIds = SCORE_TILE_IDS.food;

	it('keeps the default tiles in display order for guests', () => {
		expect(getScoreTiles(groups, tileIds, []).map((attr) => attr.id)).toEqual(tileIds);
		expect(getScoreTiles(groups, SCORE_TILE_IDS.beauty, [])).toEqual([]);
	});

	it.each([
		['nutriscore', 'nutritional_quality'],
		['nova', 'nutritional_quality'],
		['ecoscore', 'environment']
	])('can hide %s without hiding scores with no saved preference', (id, groupId) => {
		const preferences = [pref(id, 'not_important', groupId)];
		expect(getScoreTiles(groups, tileIds, preferences).map((attr) => attr.id)).toEqual(
			tileIds.filter((tileId) => tileId !== id)
		);
	});

	it('shows a poor matching preferred score only as a tile', () => {
		const preferences = [pref('nutriscore', 'important'), pref('salt', 'important')];
		expect(getScoreTiles(groups, tileIds, preferences).map((attr) => attr.id)).toContain(
			'nutriscore'
		);
		expect(getVisibleAttributes(groups, preferences, tileIds).map((attr) => attr.id)).toEqual([
			'salt'
		]);
	});

	it('does not treat a saved preference for another group as a tile override', () => {
		expect(
			getScoreTiles(groups, tileIds, [pref('nutriscore', 'not_important', 'other')])
		).toHaveLength(3);
	});
});
