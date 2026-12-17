import { describe, expect, it } from 'vitest';
import { getPreferenceRows, getScoringDefaults } from './visibleAttributes.js';
import type { UserPreference } from '#lib/stores/preferencesStore.js';

const pref = (attributeId: string, value = 'important', groupId = 'labels'): UserPreference => ({
	type: 'attribute',
	groupId,
	attributeId,
	value
});

describe('getPreferenceRows', () => {
	it('splits mandatory from other preferences and orders failing, uncertain, unknown, then matching rows', () => {
		const groups = [
			{
				id: 'labels',
				attributes: [
					{ id: 'good', status: 'known', match: 50 },
					{ id: 'unknown', status: 'unknown' },
					{ id: 'bad', status: 'known', match: 49 },
					{ id: 'no-value', status: 'known' },
					{ id: 'mandatory-51', status: 'known', match: 51 },
					{ id: 'mandatory-50', status: 'known', match: 50 },
					{ id: 'mandatory-11', status: 'known', match: 11 },
					{ id: 'mandatory-10', status: 'known', match: 10 },
					{ id: 'ignored', status: 'known', match: 0 },
					{ id: 'no_preference', status: 'known', match: 0 }
				]
			}
		];
		const preferences = [
			pref('good'),
			pref('unknown', 'very_important'),
			pref('bad'),
			pref('no-value'),
			pref('mandatory-51', 'mandatory'),
			pref('mandatory-50', 'mandatory'),
			pref('mandatory-11', 'mandatory'),
			pref('mandatory-10', 'mandatory'),
			pref('ignored', 'not_important')
		];
		const rows = getPreferenceRows(groups, preferences);
		const summary = (list: typeof rows.other) => list.map((r) => [r.attribute.id, r.verdict]);
		expect(summary(rows.mandatory)).toEqual([
			['mandatory-10', 'no_match'],
			['mandatory-50', 'may_not_match'],
			['mandatory-11', 'may_not_match'],
			['mandatory-51', 'match']
		]);
		expect(summary(rows.other)).toEqual([
			['bad', 'no_match'],
			['no-value', 'no_match'],
			['unknown', 'unknown'],
			['good', 'match']
		]);
	});

	it('matches preferences by group as well as attribute id', () => {
		const groups = [{ id: 'labels', attributes: [{ id: 'vegan', status: 'known', match: 0 }] }];
		expect(getPreferenceRows(groups, [pref('vegan', 'important', 'other')])).toEqual({
			mandatory: [],
			other: []
		});
	});
});

describe('getScoringDefaults', () => {
	it('lists defaults that count, in server order, named after the product attributes', () => {
		const groups = [
			{
				id: 'nutritional_quality',
				attributes: [{ id: 'nutriscore', name: 'Nutri-Score', icon_url: 'nutriscore-e.svg' }]
			},
			{
				id: 'processing',
				attributes: [
					{ id: 'nova', name: 'NOVA group' },
					{ id: 'additives', name: 'Additives' }
				]
			}
		];
		const defaults = [
			pref('nutriscore', 'very_important', 'nutritional_quality'),
			pref('nova', 'important', 'processing'),
			pref('additives', 'not_important', 'processing'),
			pref('ecoscore', 'important', 'environment')
		];
		expect(getScoringDefaults(groups, defaults)).toEqual([
			{ name: 'Nutri-Score', value: 'very_important', icon: 'nutriscore-e.svg' },
			{ name: 'NOVA group', value: 'important' }
		]);
	});
});
