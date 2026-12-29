import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CalculatorItem } from './calculatorStore';

const STORAGE_KEY = 'nutritionCalculatorItems';

const item = (id: string): CalculatorItem => ({
	id,
	name: `Product ${id}`,
	quantity: 100,
	nutriments: { calories: 100, proteins: 1, carbohydrates: 2, fat: 3, sugars: 4, salt: 5 }
});

describe('calculator items saved by an earlier visit', () => {
	let storage: Map<string, string>;

	const savedItems = (): CalculatorItem[] => JSON.parse(storage.get(STORAGE_KEY)!);

	beforeEach(() => {
		storage = new Map([[STORAGE_KEY, JSON.stringify([item('1')])]]);
		vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
		vi.stubGlobal('document', {});
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => storage.set(key, value)
		});
		// The store reads localStorage once per page load: import it again for each test
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	// These call the store before anything subscribes to it, like a page with the panel closed

	it('are kept when a product is added', async () => {
		const { addItemToCalculator, calculatorItems } = await import('./calculatorStore');
		addItemToCalculator(item('2'));

		expect(savedItems().map(({ id }) => id)).toEqual(['1', '2']);
		expect(get(calculatorItems).map(({ id }) => id)).toEqual(['1', '2']);
	});

	it('gain quantity when the same product is added again', async () => {
		const { addItemToCalculator, calculatorItems } = await import('./calculatorStore');
		addItemToCalculator(item('1'));

		expect(savedItems()).toEqual([{ ...item('1'), quantity: 200 }]);
		expect(get(calculatorItems)).toEqual([{ ...item('1'), quantity: 200 }]);
	});

	it.each(['not json', 'null', '{}'])('are reset when they cannot be read: %s', async (saved) => {
		storage.set(STORAGE_KEY, saved);
		const { addItemToCalculator, calculatorItems } = await import('./calculatorStore');

		expect(get(calculatorItems)).toEqual([]);

		addItemToCalculator(item('1'));
		expect(savedItems()).toEqual([item('1')]);
	});
});
