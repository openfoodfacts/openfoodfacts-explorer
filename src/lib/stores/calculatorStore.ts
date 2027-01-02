import { writable, derived } from 'svelte/store';
import { persisted } from 'svelte-local-storage-store';
import type { Nutriments } from '#lib/api/nutriments.js';

export type NutritionData = {
	calories: number | null;
	proteins: number | null;
	carbohydrates: number | null;
	fat: number | null;
	sugars: number | null;
	salt: number | null;
};

export const NUTRIENT_KEYS = [
	'calories',
	'proteins',
	'carbohydrates',
	'fat',
	'sugars',
	'salt'
] as const satisfies readonly (keyof NutritionData)[];

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export const NUTRIENT_LABELS: Record<NutrientKey, string> = {
	calories: 'Calories',
	proteins: 'Protein',
	carbohydrates: 'Carbs',
	fat: 'Fat',
	sugars: 'Sugars',
	salt: 'Salt'
};

export type NutritionTotals = {
	values: NutritionData;
	knownCounts: Record<NutrientKey, number>;
	missingCounts: Record<NutrientKey, number>;
};

export type CalculatorItem = {
	id: string;
	name: string;
	quantity: number;
	imageUrl?: string;
	nutriments: NutritionData;
};

const DEFAULT_QUANTITY_INCREMENT = 100;

export const calculatorItems = persisted<CalculatorItem[]>('nutritionCalculatorItems', []);

export const isCalculatorOpen = writable<boolean>(false);

export function missingNutrientKeys(nutriments: NutritionData): NutrientKey[] {
	return NUTRIENT_KEYS.filter((key) => nutriments[key] == null);
}

export function addItemToCalculator(item: CalculatorItem) {
	calculatorItems.update((items) => {
		const existingIndex = items.findIndex((i) => i.id === item.id);
		if (existingIndex >= 0) {
			const updatedItems = [...items];
			updatedItems[existingIndex].quantity += DEFAULT_QUANTITY_INCREMENT;
			return updatedItems;
		} else {
			return [...items, item];
		}
	});
	isCalculatorOpen.set(true);
}

export function updateItemQuantity(id: string, amount: number) {
	calculatorItems.update((items) => {
		const index = items.findIndex((item) => item.id === id);
		if (index === -1) return items;

		const updatedItems = [...items];
		const newQuantity = updatedItems[index].quantity + amount;

		if (newQuantity <= 0) {
			return items.filter((item) => item.id !== id);
		} else {
			updatedItems[index].quantity = newQuantity;
			return updatedItems;
		}
	});
}

export function removeItem(id: string) {
	calculatorItems.update((items) => items.filter((item) => item.id !== id));
}

export function clearCalculator() {
	calculatorItems.set([]);
}

export function toggleCalculator() {
	isCalculatorOpen.update((value) => !value);
}

function numberOrNull(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Extracts calculator nutrients from a product, preserving `null` for missing
 * values so they are never mistaken for a real 0.
 */
export function extractNutriments(nutriments?: Partial<Nutriments> | null): NutritionData {
	const source = nutriments ?? {};
	return {
		calories: numberOrNull(source['energy-kcal_100g']),
		proteins: numberOrNull(source.proteins_100g),
		carbohydrates: numberOrNull(source.carbohydrates_100g),
		fat: numberOrNull(source.fat_100g),
		sugars: numberOrNull(source.sugars_100g),
		salt: numberOrNull(source.salt_100g)
	};
}

function calculateTotals(items: CalculatorItem[]): NutritionTotals {
	const values: NutritionData = {
		calories: 0,
		proteins: 0,
		carbohydrates: 0,
		fat: 0,
		sugars: 0,
		salt: 0
	};
	const knownCounts = Object.fromEntries(NUTRIENT_KEYS.map((key) => [key, 0])) as Record<
		NutrientKey,
		number
	>;

	for (const item of items) {
		const factor = item.quantity / 100;
		for (const key of NUTRIENT_KEYS) {
			const value = item.nutriments[key];
			if (value != null) {
				values[key] = (values[key] ?? 0) + value * factor;
				knownCounts[key] += 1;
			}
		}
	}

	const missingCounts = Object.fromEntries(
		NUTRIENT_KEYS.map((key) => [key, items.length - knownCounts[key]])
	) as Record<NutrientKey, number>;

	for (const key of NUTRIENT_KEYS) {
		if (knownCounts[key] === 0) {
			values[key] = null;
		}
	}

	return { values, knownCounts, missingCounts };
}

export const totalNutrition = derived(calculatorItems, (items) => calculateTotals(items));
