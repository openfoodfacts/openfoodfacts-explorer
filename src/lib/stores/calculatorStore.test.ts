import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (key: string) => storage.get(key) ?? null,
	setItem: (key: string, value: string) => storage.set(key, value),
	removeItem: (key: string) => storage.delete(key)
});

const { calculatorItems, clearCalculator, extractNutriments, missingNutrientKeys, totalNutrition } =
	await import('./calculatorStore');

describe('nutrition calculator store', () => {
	beforeEach(() => {
		clearCalculator();
	});

	it('returns all-null nutrients when nutrition data is missing', () => {
		const expected = {
			calories: null,
			proteins: null,
			carbohydrates: null,
			fat: null,
			sugars: null,
			salt: null
		};

		expect(extractNutriments(undefined)).toEqual(expected);
		expect(extractNutriments(null)).toEqual(expected);
		expect(extractNutriments({})).toEqual(expected);
		expect(missingNutrientKeys(extractNutriments(undefined))).toHaveLength(6);
	});

	it('keeps real zeros and marks only missing fields as null', () => {
		const result = extractNutriments({
			'energy-kcal_100g': 539,
			proteins_100g: 6.3,
			carbohydrates_100g: 58,
			fat_100g: 0,
			sugars_100g: 56
		});

		expect(result).toEqual({
			calories: 539,
			proteins: 6.3,
			carbohydrates: 58,
			fat: 0,
			sugars: 56,
			salt: null
		});
		expect(missingNutrientKeys(result)).toEqual(['salt']);
	});

	it('reports N/A and partial totals instead of treating missing values as zero', () => {
		calculatorItems.set([
			{
				id: '1',
				name: 'Product with full data',
				quantity: 100,
				nutriments: {
					calories: 200,
					proteins: 10,
					carbohydrates: 20,
					fat: 5,
					sugars: 2,
					salt: 1
				}
			},
			{
				id: '2',
				name: 'Product with missing data',
				quantity: 100,
				nutriments: extractNutriments({ 'energy-kcal_100g': 100 })
			}
		]);

		const totals = get(totalNutrition);
		expect(totals.values.calories).toBe(300);
		expect(totals.missingCounts.calories).toBe(0);
		expect(totals.knownCounts.calories).toBe(2);
		expect(totals.values.fat).toBe(5);
		expect(totals.missingCounts.fat).toBe(1);
		expect(totals.values.salt).toBe(1);
		expect(totals.missingCounts.salt).toBe(1);
		expect(totals.values.sugars).toBe(2);
		expect(totals.missingCounts.sugars).toBe(1);
	});

	it('reports null when no item has data for a nutrient', () => {
		calculatorItems.set([
			{
				id: '1',
				name: 'No nutrition data',
				quantity: 100,
				nutriments: extractNutriments(undefined)
			}
		]);

		const totals = get(totalNutrition);
		expect(totals.values.calories).toBeNull();
		expect(totals.knownCounts.calories).toBe(0);
		expect(totals.missingCounts.calories).toBe(1);
	});
});
