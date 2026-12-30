import { describe, expect, it } from 'vitest';
import { byVerdict, getPreferenceRows } from './visibleAttributes.js';
import type { UserPreference } from '#lib/stores/preferencesStore.js';

const pref = (attributeId: string, value = 'important', groupId = 'labels'): UserPreference => ({
	type: 'attribute',
	groupId,
	attributeId,
	value
});

describe('getPreferenceRows', () => {
	it('keeps each preference value and orders failing, uncertain, unknown, then matching rows', () => {
		const groups = [
			{
				id: 'labels',
				attributes: [
					{ id: 'good', status: 'known', match: 51 },
					{ id: 'maybe', status: 'known', match: 50 },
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
			pref('maybe'),
			pref('unknown', 'very_important'),
			pref('bad'),
			pref('no-value'),
			pref('mandatory-51', 'mandatory'),
			pref('mandatory-50', 'mandatory'),
			pref('mandatory-11', 'mandatory'),
			pref('mandatory-10', 'mandatory'),
			pref('ignored', 'not_important')
		];
		const rows = getPreferenceRows(groups, preferences).toSorted(byVerdict);
		expect(rows.map((row) => [row.attribute.id, row.value, row.verdict])).toEqual([
			['bad', 'important', 'no_match'],
			['no-value', 'important', 'no_match'],
			['mandatory-10', 'mandatory', 'no_match'],
			['maybe', 'important', 'may_not_match'],
			['mandatory-50', 'mandatory', 'may_not_match'],
			['mandatory-11', 'mandatory', 'may_not_match'],
			['unknown', 'very_important', 'unknown'],
			['good', 'important', 'match'],
			['mandatory-51', 'mandatory', 'match']
		]);
	});

	it('matches preferences by group as well as attribute id', () => {
		const groups = [{ id: 'labels', attributes: [{ id: 'vegan', status: 'known', match: 0 }] }];
		expect(getPreferenceRows(groups, [pref('vegan', 'important', 'other')])).toEqual([]);
	});

	it('lists only the attributes that count, in product order', () => {
		const groups = [
			{ id: 'nutritional_quality', attributes: [{ id: 'nutriscore', name: 'Nutri-Score' }] },
			{
				id: 'processing',
				attributes: [
					{ id: 'nova', name: 'NOVA group' },
					{ id: 'additives', name: 'Additives' }
				]
			}
		];
		const defaults = [
			pref('nova', 'important', 'processing'),
			pref('nutriscore', 'very_important', 'nutritional_quality'),
			pref('additives', 'not_important', 'processing'),
			pref('ecoscore', 'important', 'environment')
		];
		const rows = getPreferenceRows(groups, defaults);
		expect(rows.map((row) => [row.attribute.name, row.value])).toEqual([
			['Nutri-Score', 'very_important'],
			['NOVA group', 'important']
		]);
	});
});
