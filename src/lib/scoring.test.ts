import { describe, expect, it } from 'vitest';
import { calculateScore, getMismatchedAttributes } from './scoring';
import type { UserPreference } from '#lib/stores/preferencesStore.js';

const pref = (attributeId: string, value: string): UserPreference => ({
	type: 'attribute',
	groupId: 'labels',
	attributeId,
	value
});

describe('getMismatchedAttributes', () => {
	const groups = [
		{
			id: 'labels',
			attributes: [
				{ id: 'vegan', match: 0, status: 'known' },
				{ id: 'palm_oil_free', match: 10, status: 'known' },
				{ id: 'organic', match: 11, status: 'known' },
				{ id: 'fair_trade', match: 0, status: 'unknown' },
				{ id: 'no_gluten', match: 0, status: 'known' }
			]
		}
	];

	it('returns known attributes at or below the mismatch match for important preferences', () => {
		const prefs = [
			pref('vegan', 'mandatory'),
			pref('palm_oil_free', 'important'),
			pref('organic', 'very_important'),
			pref('fair_trade', 'important'),
			pref('no_gluten', 'not_important')
		];
		expect(getMismatchedAttributes(groups, prefs).map((a) => a.id)).toEqual([
			'vegan',
			'palm_oil_free'
		]);
	});

	it('ignores attributes without a preference', () => {
		expect(getMismatchedAttributes(groups, [])).toEqual([]);
	});
});

describe('calculateScore', () => {
	const prefs = [pref('vegan', 'mandatory'), pref('organic', 'important')];
	const productWithVeganMatch = (match: number) => [
		{
			id: 'labels',
			attributes: [
				{ id: 'vegan', match, status: 'known' },
				{ id: 'organic', match: 100, status: 'known' }
			]
		}
	];

	it('scores 0 when a mandatory attribute does not match', () => {
		expect(calculateScore(productWithVeganMatch(10), prefs)).toMatchObject({
			score: 0,
			matchStatus: 'does_not_match'
		});
	});

	it('keeps the weighted score when a mandatory attribute may not match', () => {
		expect(calculateScore(productWithVeganMatch(11), prefs)).toMatchObject({
			score: 41,
			matchStatus: 'may_not_match'
		});
	});

	const attr = (id: string, match: number | undefined, status = 'known') => ({ id, match, status });
	const groups = (...attributes: ReturnType<typeof attr>[]) => [{ id: 'labels', attributes }];

	it('is an unknown match when no preference has a weight', () => {
		const product = groups(attr('vegan', 90), attr('organic', 80));
		for (const prefs of [[], [pref('vegan', 'not_important'), pref('organic', 'not_important')]]) {
			expect(calculateScore(product, prefs)).toMatchObject({
				score: 0,
				matchStatus: 'unknown_match',
				totalWeights: 0
			});
		}
	});

	it('is an unknown match when the product has no attributes', () => {
		expect(calculateScore([], [pref('vegan', 'important')]).matchStatus).toBe('unknown_match');
	});

	it('is an unknown match when a mandatory attribute is unknown', () => {
		const product = groups(attr('vegan', undefined, 'unknown'), attr('organic', 100));
		const prefs = [pref('vegan', 'mandatory'), pref('organic', 'very_important')];
		expect(calculateScore(product, prefs).matchStatus).toBe('unknown_match');
	});

	it('is an unknown match when unknown attributes carry half the weight', () => {
		const product = groups(attr('vegan', undefined, 'unknown'), attr('organic', 100));
		const prefs = [pref('vegan', 'important'), pref('organic', 'important')];
		expect(calculateScore(product, prefs)).toMatchObject({
			score: 50,
			matchStatus: 'unknown_match'
		});
	});

	it('leaves the match of unknown attributes out of the score', () => {
		const product = groups(
			attr('vegan', 100, 'unknown'),
			attr('organic', 100),
			attr('fair_trade', 100)
		);
		const prefs = [
			pref('vegan', 'important'),
			pref('organic', 'important'),
			pref('fair_trade', 'important')
		];
		expect(calculateScore(product, prefs)).toMatchObject({ score: 67, matchStatus: 'good_match' });
	});

	it('does not match when a known mandatory attribute matches 10 or less', () => {
		const product = groups(attr('vegan', 10), attr('organic', 100));
		const prefs = [pref('vegan', 'mandatory'), pref('organic', 'important')];
		expect(calculateScore(product, prefs).matchStatus).toBe('does_not_match');
	});

	it('puts a known mandatory mismatch before a mandatory unknown', () => {
		const prefs = [pref('vegan', 'mandatory'), pref('organic', 'mandatory')];
		const status = (vegan: number) =>
			calculateScore(groups(attr('vegan', vegan), attr('organic', undefined, 'unknown')), prefs)
				.matchStatus;
		expect(status(10)).toBe('does_not_match');
		expect(status(50)).toBe('may_not_match');
	});

	it('may not match when a known mandatory attribute matches 50 or less', () => {
		const product = groups(attr('vegan', 50));
		expect(calculateScore(product, [pref('vegan', 'mandatory')]).matchStatus).toBe('may_not_match');
	});

	it('grades the weighted score before rounding it', () => {
		const prefs = [pref('vegan', 'important'), pref('organic', 'important')];
		const result = (vegan: number, organic: number) =>
			calculateScore(groups(attr('vegan', vegan), attr('organic', organic)), prefs);
		expect(result(74, 75)).toMatchObject({ score: 75, matchStatus: 'good_match' });
		expect(result(49, 50)).toMatchObject({ score: 50, matchStatus: 'poor_match' });
	});

	it('grades known attributes by their weighted score', () => {
		const prefs = [pref('vegan', 'very_important'), pref('organic', 'important')];
		const status = (vegan: number, organic: number) =>
			calculateScore(groups(attr('vegan', vegan), attr('organic', organic)), prefs).matchStatus;
		expect(status(90, 60)).toBe('very_good_match');
		expect(status(60, 30)).toBe('good_match');
		expect(status(30, 30)).toBe('poor_match');
	});
});
