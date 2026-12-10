import { describe, expect, it } from 'vitest';

import type { Nutriments, Product } from '#lib/api.js';
import {
	getNutritionIssues,
	getServingSizeValidationResult,
	nutrimentsForSave,
	nutrientAmountForDisplay,
	nutrientAmountInGrams,
	isMacronutrientEnergyCheckSkipped
} from './nutrition';

describe('getNutritionIssues', () => {
	it('checks a per-100g energy pair when the serving pair is missing', () => {
		const product = {
			nutrition_data_per: 'serving',
			nutriments: { 'energy-kj_100g': 100, 'energy-kcal_100g': 100 }
		} as Product;

		expect(getNutritionIssues(product)).toEqual([
			expect.objectContaining({ field: 'energy', severity: 'warning' })
		]);
	});

	it('never compares per-100g energy with per-serving energy or macronutrients', () => {
		const product = {
			nutrition_data_per: 'serving',
			nutriments: { 'energy-kj_100g': 1674, 'energy-kcal_100g': 400, carbohydrates: 25 }
		} as Product;

		expect(getNutritionIssues(product)).toEqual([]);
		product.nutriments['energy-kcal_serving'] = 100;
		expect(getNutritionIssues(product)).toEqual([]);
		product.nutriments['energy-kcal_serving'] = 250;
		expect(getNutritionIssues(product)).toEqual([
			expect.objectContaining({ field: 'all', severity: 'warning' })
		]);
	});

	it('treats a cleared carbohydrate field as missing while preserving the check for zero', () => {
		const product = { nutriments: { sugars: 10.6, carbohydrates: '' } } as unknown as Product;

		expect(getNutritionIssues(product)).toEqual([]);
		product.nutriments.carbohydrates = 0;
		expect(getNutritionIssues(product)).toEqual([
			expect.objectContaining({ field: 'sugars', severity: 'error' })
		]);
	});
});

describe('nutrimentsForSave', () => {
	describe.each(['100g', 'serving'] as const)('per %s', (basis) => {
		it.each([90, 0, ''] as const)('saves an additional energy-from-fat amount of %s', (amount) => {
			const original = {
				'energy-from-fat': 45,
				'energy-from-fat_100g': 45,
				'energy-from-fat_serving': 15,
				'energy-from-fat_value': 45,
				'energy-from-fat_unit': 'kcal'
			} as Partial<Nutriments>;
			const product = {
				nutrition_data_per: basis,
				nutriments: { ...original, 'energy-from-fat': amount }
			} as unknown as Product;

			const result = nutrimentsForSave(product, original as Nutriments);

			expect(result[`energy-from-fat_${basis}`]).toBe(amount);
			expect(result['energy-from-fat_unit']).toBe('kcal');
			expect(result).not.toHaveProperty(`energy-from-fat_${basis === '100g' ? 'serving' : '100g'}`);
		});

		it.each([
			['fat', 'g', 10, 10],
			['fat', 'g', 0, 0],
			['calcium', 'mg', 0.003, 3],
			['calcium', 'mg', 0, 0],
			['vitamin-d', 'µg', 0.000005, 5],
			['vitamin-d', 'µg', 0, 0]
		] as const)(
			'saves re-entered %s in %s after wiping an original amount of %s grams',
			(nutrient, unit, grams, labelAmount) => {
				const original = {
					[nutrient]: grams,
					[`${nutrient}_100g`]: grams,
					[`${nutrient}_serving`]: grams,
					[`${nutrient}_unit`]: unit,
					[`${nutrient}_value`]: labelAmount
				} as Nutriments;
				const product = {
					nutrition_data_per: basis,
					nutriments: {
						...Object.fromEntries(Object.keys(original).map((key) => [key, ''])),
						[nutrient]: grams,
						[`${nutrient}_unit`]: unit
					}
				} as Product;

				const result = nutrimentsForSave(product, original);

				expect(result[`${nutrient}_${basis}`]).toBe(labelAmount);
				expect(result[`${nutrient}_unit`]).toBe(unit);
				expect(result).not.toHaveProperty(`${nutrient}_${basis === '100g' ? 'serving' : '100g'}`);
			}
		);

		it('saves the original mass re-entered after wiping its unit', () => {
			const original = {
				fat: 10,
				[`fat_${basis}`]: 10,
				fat_unit: 'g',
				fat_value: 10
			} as Nutriments;
			const product = {
				nutrition_data_per: basis,
				nutriments: { fat: 10, [`fat_${basis}`]: '', fat_unit: '', fat_value: '' }
			} as unknown as Product;

			expect(nutrimentsForSave(product, original)[`fat_${basis}`]).toBe(10);
		});

		it.each([100, 0, ''])('preserves replacement energy %s after wiping all values', (amount) => {
			const original = {
				energy: 100,
				[`energy_${basis}`]: 100,
				energy_unit: 'kJ',
				energy_value: 100,
				'energy-kj': 100,
				[`energy-kj_${basis}`]: 100,
				'energy-kj_value': 100,
				'energy-kcal': 24,
				[`energy-kcal_${basis}`]: 24,
				'energy-kcal_value': 24
			} as Nutriments;
			const product = {
				nutrition_data_per: basis,
				nutriments: {
					...Object.fromEntries(Object.keys(original).map((key) => [key, ''])),
					[`energy-kj_${basis}`]: amount,
					[`energy-kcal_${basis}`]: amount
				}
			} as Product;
			const result = nutrimentsForSave(product, original);

			expect(result[`energy-kj_${basis}`]).toBe(amount);
			expect(result[`energy-kcal_${basis}`]).toBe(amount);
			expect(result).not.toHaveProperty(`energy_${basis}`);
		});

		it('keeps energy edits authoritative over unsuffixed and label values', () => {
			const original = {
				energy: 100,
				[`energy_${basis}`]: 100,
				'energy-kj': 100,
				[`energy-kj_${basis}`]: 100,
				'energy-kj_value': 100,
				'energy-kcal': 24,
				[`energy-kcal_${basis}`]: 24,
				'energy-kcal_value': 24
			} as Nutriments;
			const product = {
				nutrition_data_per: basis,
				nutriments: {
					...original,
					energy: '',
					'energy-kj': '',
					'energy-kj_value': '',
					'energy-kcal': '',
					'energy-kcal_value': ''
				}
			} as unknown as Product;
			const result = nutrimentsForSave(product, original);

			expect(result[`energy-kj_${basis}`]).toBe(100);
			expect(result[`energy-kcal_${basis}`]).toBe(24);
			expect(result).not.toHaveProperty(`energy_${basis}`);
		});

		it('clears removed additional nutrients without resending their old mass', () => {
			const original = {
				calcium: 0.003,
				calcium_100g: 0.003,
				calcium_serving: 0.0009,
				calcium_value: 3,
				calcium_unit: 'mg'
			} as Partial<Nutriments>;
			const product = {
				nutrition_data_per: basis,
				nutriments: { ...original, calcium: '' }
			} as unknown as Product;
			const result = nutrimentsForSave(product, original as Nutriments);

			expect(result[`calcium_${basis}`]).toBe('');
			expect(result.calcium_unit).toBe('mg');
			expect(result).not.toHaveProperty(`calcium_${basis === '100g' ? 'serving' : '100g'}`);
		});
	});

	it.each(['100g', 'serving'] as const)(
		'keeps the displayed amount for a unit-only edit per %s',
		(basis) => {
			const original = {
				sodium: 0.2,
				['sodium_' + basis]: 0.2,
				sodium_value: 200,
				sodium_unit: 'mg'
			} as Nutriments;
			const product = {
				nutrition_data_per: basis,
				nutriments: { ...original, sodium_unit: 'g' }
			} as Product;

			expect(nutrimentsForSave(product, original)).toMatchObject({
				['sodium_' + basis]: 0.2,
				sodium_unit: 'g'
			});
		}
	);

	it('retains explicit blanks and omits conflicting legacy energy', () => {
		const original = {
			carbohydrates: 12,
			carbohydrates_100g: 12,
			energy_100g: 180,
			energy_unit: 'kJ',
			'energy-kcal_100g': 43
		} as Nutriments;
		const product = {
			nutriments: {
				...original,
				carbohydrates: '',
				'energy-kj_100g': 43,
				'energy-kcal_100g': 180
			}
		} as unknown as Product;
		const result = nutrimentsForSave(product, original);

		expect(result).toMatchObject({
			carbohydrates_100g: '',
			'energy-kj_100g': 43,
			'energy-kcal_100g': 180
		});
		expect(result).not.toHaveProperty('energy_100g');
	});

	it('uses edited values per serving and preserves the declared unit of untouched values', () => {
		const original = {
			carbohydrates: 15,
			carbohydrates_serving: 15,
			carbohydrates_100g: 60,
			carbohydrates_unit: 'g',
			sodium: 0.2,
			sodium_serving: 0.2,
			sodium_100g: 0.8,
			sodium_value: 200,
			sodium_unit: 'mg'
		} as Nutriments;
		const product = {
			nutrition_data_per: 'serving',
			nutriments: { ...original, carbohydrates: 16, proteins: 0 }
		} as Product;

		expect(nutrimentsForSave(product, original)).toMatchObject({
			carbohydrates_serving: 16,
			proteins_serving: 0,
			sodium_serving: 200,
			sodium_unit: 'mg'
		});
		expect(nutrimentsForSave(product, original)).not.toHaveProperty('carbohydrates_100g');
	});
});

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

describe('nutrient units in the editor', () => {
	it.each([
		['g', 0.0428],
		['mg', 42.8],
		['µg', 42800]
	] as const)(
		'displays 0.0428 grams in %s and converts typed amounts back to grams',
		(unit, amount) => {
			expect(nutrientAmountForDisplay(0.0428, unit)).toBe(amount);
			expect(nutrientAmountInGrams(amount, unit)).toBe(0.0428);
		}
	);

	it('keeps a cleared amount empty and accepts zero', () => {
		expect(nutrientAmountForDisplay('', 'mg')).toBe('');
		expect(nutrientAmountInGrams('', 'mg')).toBe('');
		expect(nutrientAmountForDisplay(0, 'mg')).toBe(0);
	});

	it.each(['100g', 'serving'] as const)('saves an edited mg amount per %s', (basis) => {
		const original = {
			sodium: 0.0428,
			[`sodium_${basis}`]: 0.0428,
			sodium_value: 42.8,
			sodium_unit: 'mg'
		} as Nutriments;
		const product = {
			nutrition_data_per: basis,
			nutriments: { ...original, sodium: 0.05 }
		} as Product;
		expect(nutrimentsForSave(product, original)).toMatchObject({
			[`sodium_${basis}`]: 50,
			sodium_unit: 'mg'
		});
	});

	it('reports when serving energy is missing without using per-100g energy', () => {
		const product = {
			nutrition_data_per: 'serving',
			nutriments: { carbohydrates: 25, 'energy-kcal_100g': 400 }
		} as Product;
		expect(isMacronutrientEnergyCheckSkipped(product)).toBe(true);
		product.nutriments['energy-kcal_serving'] = 100;
		expect(isMacronutrientEnergyCheckSkipped(product)).toBe(false);
	});
});
