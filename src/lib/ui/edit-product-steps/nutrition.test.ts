import { describe, expect, it } from 'vitest';

import type { FormNutrient } from '#lib/api.js';

import { getNutritionIssues, getServingSizeValidationResult, type Issue } from './nutrition';

/** Builds a column from `{ fat: 500, fat_unit: 'mg' }`, to keep the cases short */
function columnWith(values: Record<string, unknown>): Record<string, FormNutrient> {
	const ids = Object.keys(values).filter((key) => !key.endsWith('_unit'));
	return Object.fromEntries(
		ids.map((id) => [
			id,
			{ value_string: String(values[id]), unit: String(values[`${id}_unit`] ?? '') }
		])
	);
}

function issuesFor(column: Record<string, FormNutrient>, field: string): Issue[] {
	return getNutritionIssues(column).filter((issue) => issue.field === field);
}

const units = [
	'g',
	'grammo',
	'克',
	'ml',
	'millilitro',
	'mcg',
	'microgrammo',
	'µg',
	'percent',
	'percento',
	'%'
];

describe('getServingSizeValidationResult', () => {
	it('shows an error when the input has no number at all', () => {
		const issue = getServingSizeValidationResult('large portion', units);

		expect(issue).toBe('missing-number');
	});

	it('shows an error when the input is only a number', () => {
		const issue = getServingSizeValidationResult('100', units);

		expect(issue).toBe('missing-unit');
	});

	it('shows a warning when the number is there but the unit is unknown', () => {
		const issue = getServingSizeValidationResult('1 pcs', units);

		expect(issue).toBe('unknown-unit');
	});

	it('does not let punctuation contribute to identifying an unknown unit', () => {
		const issue = getServingSizeValidationResult('100)', units);

		expect(issue).toBe('missing-unit');
	});

	it('accepts units exposed by the taxonomy regardless of position', () => {
		expect(getServingSizeValidationResult('1 serving (30 g)', units)).toBe('valid');
		expect(getServingSizeValidationResult('1 serving (30 克)', units)).toBe('valid');
		expect(getServingSizeValidationResult('50 µg', units)).toBe('valid');
		expect(getServingSizeValidationResult('250ml', units)).toBe('valid');
		expect(getServingSizeValidationResult('1.5 ml', units)).toBe('valid');
		expect(getServingSizeValidationResult('1,5 ml', units)).toBe('valid');
		expect(getServingSizeValidationResult('10 %', units)).toBe('valid');
		expect(getServingSizeValidationResult('ml 250', units)).toBe('valid');
	});

	it('shows a warning when text does not contain a standalone unit token', () => {
		const issue = getServingSizeValidationResult('1 ggg', units);

		expect(issue).toBe('unknown-unit');
	});

	it('shows no issue for an empty serving size', () => {
		const issue = getServingSizeValidationResult('', units);

		expect(issue).toBe('valid');
	});
});

describe('getNutritionIssues per 100 ml', () => {
	// A syrup can hold more than 100 g of sugars in 100 ml
	const syrup = columnWith({ carbohydrates: 110, sugars: 110 });

	it('does not apply the 100 g limits', () => {
		expect(getNutritionIssues(syrup, '100ml')).toEqual([]);
	});

	it('still applies them per 100 g', () => {
		expect(getNutritionIssues(syrup, '100g')).not.toEqual([]);
	});
});

describe('getNutritionIssues unit handling', () => {
	it('treats a missing unit as grams', () => {
		const column = columnWith({ sugars: 116, carbohydrates: 120 });

		expect(issuesFor(column, 'sugars')).toHaveLength(1);
	});

	it('does not flag milligrams as more than 100g', () => {
		const column = columnWith({ fat: 500, fat_unit: 'mg', salt: 500, salt_unit: 'mg' });

		expect(issuesFor(column, 'fat')).toEqual([]);
		expect(issuesFor(column, 'salt')).toEqual([]);
	});

	it('does not flag micrograms as more than 100g', () => {
		const column = columnWith({ salt: 500000, salt_unit: 'µg' });

		expect(issuesFor(column, 'salt')).toEqual([]);
	});

	it('still flags a value that really exceeds 100g', () => {
		const column = columnWith({ salt: 500, salt_unit: 'g' });

		expect(issuesFor(column, 'salt')).toHaveLength(1);
	});

	it('skips macro aggregations when a macro unit cannot be converted', () => {
		const column = columnWith({
			proteins: 50,
			proteins_unit: 'oz',
			carbohydrates: 10,
			carbohydrates_unit: 'g',
			'energy-kcal': 10
		});

		expect(issuesFor(column, 'all')).toEqual([]);
	});

	it('sums macros in grams across different units', () => {
		const withinLimit = columnWith({
			proteins: 30,
			carbohydrates: 30,
			fat: 30,
			salt: 500,
			salt_unit: 'mg'
		});

		expect(issuesFor(withinLimit, 'all')).toEqual([]);

		const aboveLimit = columnWith({
			proteins: 30,
			carbohydrates: 30,
			fat: 30,
			salt: 500,
			salt_unit: 'g'
		});

		expect(issuesFor(aboveLimit, 'all')).toHaveLength(1);
	});

	it('compares sugars and carbohydrates across units', () => {
		expect(
			issuesFor(
				columnWith({
					sugars: 6,
					sugars_unit: 'g',
					carbohydrates: 5000,
					carbohydrates_unit: 'mg'
				}),
				'sugars'
			)
		).toHaveLength(1);

		expect(
			issuesFor(
				columnWith({
					sugars: 5000,
					sugars_unit: 'mg',
					carbohydrates: 6,
					carbohydrates_unit: 'g'
				}),
				'sugars'
			)
		).toEqual([]);
	});

	describe('alcohol', () => {
		it('converts % vol to grams for the energy check', () => {
			// 5 % vol ≈ 3.945 g of ethanol ≈ 27.615 kcal.
			const column = columnWith({
				alcohol: 5,
				alcohol_unit: '% vol',
				'energy-kcal': 27.615
			});

			expect(issuesFor(column, 'all')).toEqual([]);
		});

		it('reports an energy mismatch using the converted alcohol value', () => {
			// Treating the raw 5 as grams would calculate 35 kcal and match the
			// declared energy, so this only passes with the % vol conversion.
			const column = columnWith({
				alcohol: 5,
				alcohol_unit: '% vol',
				'energy-kcal': 35
			});

			expect(issuesFor(column, 'all')).toHaveLength(1);
		});

		it('includes alcohol declared as % vol in the macro sum', () => {
			// 98 g of other macros + 3.945 g of alcohol exceeds 100 g.
			const column = columnWith({
				carbohydrates: 98,
				alcohol: 5,
				alcohol_unit: '% vol'
			});

			expect(issuesFor(column, 'all')).toHaveLength(1);
		});
	});
});
