import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { withUpdatedNutriment } from './nutriments';
import { addOrEditProductV2, type Product } from './product';

const fixture = JSON.parse(readFileSync(resolve('e2e/fixtures/product-rich.json'), 'utf-8')) as {
	product: Product;
};

/** Captures the FormData body that the real OpenFoodFacts SDK posts to /cgi/product_jqm2.pl. */
async function submitAndCaptureFormData(product: Product): Promise<FormData> {
	let capturedBody: BodyInit | null | undefined;
	const fetchStub = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
		capturedBody = init?.body;
		return new Response(JSON.stringify({ status: 1, status_verbose: 'fields saved' }), {
			status: 200,
			headers: { 'Content-Type': 'application/json' }
		});
	});

	const ok = await addOrEditProductV2(fetchStub as unknown as typeof window.fetch, product);
	expect(ok).toBe(true);
	expect(capturedBody).toBeInstanceOf(FormData);
	return capturedBody as FormData;
}

describe('nutrient save serialization (issue #2312)', () => {
	it('sends updated values for bare default, additional, and newly added nutrients', async () => {
		const editedProduct: Product = structuredClone(fixture.product);
		editedProduct.nutriments = withUpdatedNutriment(editedProduct.nutriments, 'fat', 42);
		editedProduct.nutriments = withUpdatedNutriment(editedProduct.nutriments, 'added-sugars', 12);
		editedProduct.nutriments = withUpdatedNutriment(
			editedProduct.nutriments,
			'energy-kj_100g',
			1999
		);
		editedProduct.nutriments = { ...editedProduct.nutriments, calcium_unit: 'mg' };
		editedProduct.nutriments = withUpdatedNutriment(editedProduct.nutriments, 'calcium', 120);

		const form = await submitAndCaptureFormData(editedProduct);

		expect(form.get('nutriment_energy-kj')).toBe('1999');
		expect(form.get('nutriment_fat')).toBe('42');
		expect(form.get('nutriment_added-sugars')).toBe('12');
		expect(form.get('nutriment_calcium')).toBe('120');
		expect(form.get('nutriment_calcium_unit')).toBe('mg');
		expect(editedProduct.nutriments['energy-kj_100g_100g']).toBeUndefined();
	});

	it('sends an empty string when clearing an existing nutrient', async () => {
		const editedProduct: Product = structuredClone(fixture.product);
		editedProduct.nutriments = withUpdatedNutriment(editedProduct.nutriments, 'fat', '');

		const form = await submitAndCaptureFormData(editedProduct);

		expect(form.get('nutriment_fat')).toBe('');
		expect(editedProduct.nutriments.fat).toBe('');
		expect(editedProduct.nutriments.fat_100g).toBe('');
	});

	it('does not mirror derived keys onto _100g', () => {
		const updated = withUpdatedNutriment({ fat_unit: 'g' }, 'fat_unit', 'mg');

		expect(updated.fat_unit).toBe('mg');
		expect(updated.fat_unit_100g).toBeUndefined();
	});

	it('keeps nutrition_data_per as serving and preserves other _serving nutrients on a _serving-only product', async () => {
		const servingProduct: Product = {
			...structuredClone(fixture.product),
			nutriments: {
				fat: 3,
				fat_serving: 3,
				fat_unit: 'g',
				sugars: 1.5,
				sugars_serving: 1.5,
				sugars_unit: 'g'
			} as Product['nutriments']
		};
		servingProduct.nutriments = withUpdatedNutriment(servingProduct.nutriments, 'fat', 5);

		const form = await submitAndCaptureFormData(servingProduct);

		expect(servingProduct.nutriments.fat).toBe(5);
		expect(servingProduct.nutriments.fat_serving).toBe(5);
		expect(servingProduct.nutriments.fat_100g).toBeUndefined();
		expect(form.get('nutrition_data_per')).toBe('serving');
		expect(form.get('nutriment_fat')).toBe('5');
		expect(form.get('nutriment_sugars')).toBe('1.5');
	});

	it('keeps nutrition_data_per as 100g on a mixed product with both _100g and _serving keys', async () => {
		const mixedProduct: Product = {
			...structuredClone(fixture.product),
			nutriments: {
				fat: 10,
				fat_100g: 10,
				fat_serving: 3,
				fat_unit: 'g',
				sugars: 5,
				sugars_100g: 5,
				sugars_serving: 1.5,
				sugars_unit: 'g'
			} as Product['nutriments']
		};
		mixedProduct.nutriments = withUpdatedNutriment(mixedProduct.nutriments, 'fat', 12);

		const form = await submitAndCaptureFormData(mixedProduct);

		expect(mixedProduct.nutriments.fat).toBe(12);
		expect(mixedProduct.nutriments.fat_100g).toBe(12);
		expect(mixedProduct.nutriments.fat_serving).toBe(3);
		expect(form.get('nutrition_data_per')).toBe('100g');
		expect(form.get('nutriment_fat')).toBe('12');
		expect(form.get('nutriment_sugars')).toBe('5');
	});

	it('mirrors to _100g when no _100g or _serving suffix is present', async () => {
		const bareProduct: Product = {
			...structuredClone(fixture.product),
			nutriments: {
				fat: 7,
				fat_unit: 'g'
			} as Product['nutriments']
		};
		bareProduct.nutriments = withUpdatedNutriment(bareProduct.nutriments, 'fat', 9);

		const form = await submitAndCaptureFormData(bareProduct);

		expect(bareProduct.nutriments.fat).toBe(9);
		expect(bareProduct.nutriments.fat_100g).toBe(9);
		expect(bareProduct.nutriments.fat_serving).toBeUndefined();
		expect(form.get('nutrition_data_per')).toBe('100g');
		expect(form.get('nutriment_fat')).toBe('9');
	});
});
