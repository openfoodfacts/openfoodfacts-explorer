import { describe, expect, it } from 'vitest';
import type { Product } from '@openfoodfacts/openfoodfacts-nodejs';

import {
	calculatePercentageDiff,
	formatBrandAndQuantity,
	getBestValue,
	getDirection,
	getNovaComparison,
	getNutrientValue,
	getProductDisplayName,
	getRank,
	getScoreComparison,
	getWorstValue
} from './comparison';

function productWith(nutriments: Record<string, number | string>): Product {
	return { nutriments } as unknown as Product;
}

describe('getDirection', () => {
	it('prefers lower sugar and higher fiber', () => {
		expect(getDirection('sugars_100g')).toBe('min');
		expect(getDirection('fiber_100g')).toBe('max');
	});

	it('prefers lower values for an unknown nutrient', () => {
		expect(getDirection('unknown_100g')).toBe('min');
	});
});

describe('getNutrientValue', () => {
	it('reads fiber_100g', () => {
		expect(getNutrientValue(productWith({ fiber_100g: 10 }), 'fiber_100g')).toBe(10);
	});

	it('falls back to fibers_100g', () => {
		expect(getNutrientValue(productWith({ fibers_100g: 6.4 }), 'fiber_100g')).toBe(6.4);
	});

	it('uses fiber_100g when both keys are present', () => {
		const product = productWith({ fiber_100g: 10, fibers_100g: 6.4 });

		expect(getNutrientValue(product, 'fiber_100g')).toBe(10);
	});

	it('parses string values', () => {
		expect(getNutrientValue(productWith({ sugars_100g: '4.2' }), 'sugars_100g')).toBe(4.2);
	});

	it('returns null for a string that is not a number', () => {
		expect(getNutrientValue(productWith({ sugars_100g: 'abc' }), 'sugars_100g')).toBeNull();
	});

	it('returns null when the nutrient is missing', () => {
		expect(getNutrientValue(productWith({}), 'fiber_100g')).toBeNull();
	});

	it('returns null when the product has no nutriments', () => {
		const product = {} as unknown as Product;

		expect(getNutrientValue(product, 'sugars_100g')).toBeNull();
	});
});

describe('calculatePercentageDiff', () => {
	it('returns a positive difference when the value is higher', () => {
		expect(calculatePercentageDiff(5, 4)).toBe(25);
	});

	it('returns a negative difference when the value is lower', () => {
		expect(calculatePercentageDiff(3, 4)).toBe(-25);
	});

	it('returns null when the reference is 0', () => {
		expect(calculatePercentageDiff(10.6, 0)).toBeNull();
	});
});

describe('getBestValue and getWorstValue', () => {
	const products = [
		productWith({ sugars_100g: 4.2 }),
		productWith({}),
		productWith({ sugars_100g: 10.6 }),
		productWith({ sugars_100g: 5.5 })
	];

	it('skips products without the nutrient', () => {
		expect(getBestValue(products, 'sugars_100g')).toBe(4.2);
		expect(getWorstValue(products, 'sugars_100g')).toBe(10.6);
	});

	it('returns null when no product has the nutrient', () => {
		expect(getBestValue(products, 'fiber_100g')).toBeNull();
		expect(getWorstValue(products, 'fiber_100g')).toBeNull();
	});
});

describe('getRank', () => {
	it('marks the lower value as best for nutrients where less is better', () => {
		const products = [productWith({ sugars_100g: 4.2 }), productWith({ sugars_100g: 5.5 })];

		expect(getRank(products, 'sugars_100g', 4.2)).toEqual({ isBest: true, isWorst: false });
		expect(getRank(products, 'sugars_100g', 5.5)).toEqual({ isBest: false, isWorst: true });
	});

	it('marks the higher value as best for nutrients where more is better', () => {
		const products = [productWith({ fiber_100g: 10 }), productWith({ fiber_100g: 6.4 })];

		expect(getRank(products, 'fiber_100g', 10)).toEqual({ isBest: true, isWorst: false });
		expect(getRank(products, 'fiber_100g', 6.4)).toEqual({ isBest: false, isWorst: true });
	});

	it('marks neither for a value in the middle', () => {
		const products = [
			productWith({ salt_100g: 0.3 }),
			productWith({ salt_100g: 1.1 }),
			productWith({ salt_100g: 0.7 })
		];

		expect(getRank(products, 'salt_100g', 0.7)).toEqual({ isBest: false, isWorst: false });
	});

	it('marks every product that shares the best value', () => {
		const products = [
			productWith({ salt_100g: 0 }),
			productWith({ salt_100g: 0 }),
			productWith({ salt_100g: 1 })
		];

		expect(getRank(products, 'salt_100g', 0)).toEqual({ isBest: true, isWorst: false });
		expect(getRank(products, 'salt_100g', 1)).toEqual({ isBest: false, isWorst: true });
	});

	it('does not rank when only one product has the nutrient', () => {
		const products = [productWith({ salt_100g: 1 }), productWith({})];

		expect(getRank(products, 'salt_100g', 1)).toEqual({ isBest: false, isWorst: false });
	});

	it('does not rank when all values are equal', () => {
		const products = [productWith({ salt_100g: 0 }), productWith({ salt_100g: 0 })];

		expect(getRank(products, 'salt_100g', 0)).toEqual({ isBest: false, isWorst: false });
	});
});

describe('formatBrandAndQuantity', () => {
	it('joins brand and quantity with a middle dot', () => {
		const product = { brands: 'Ferrero', quantity: '400 g' } as unknown as Product;

		expect(formatBrandAndQuantity(product)).toBe('Ferrero · 400 g');
	});

	it('trims whitespace around brand and quantity', () => {
		const product = { brands: '  Ferrero  ', quantity: ' 400 g ' } as unknown as Product;

		expect(formatBrandAndQuantity(product)).toBe('Ferrero · 400 g');
	});

	it('returns only brand when quantity is missing or blank', () => {
		expect(formatBrandAndQuantity({ brands: 'Ferrero' } as unknown as Product)).toBe('Ferrero');
		expect(
			formatBrandAndQuantity({ brands: 'Ferrero', quantity: '   ' } as unknown as Product)
		).toBe('Ferrero');
	});

	it('returns only quantity when brand is missing or blank', () => {
		expect(formatBrandAndQuantity({ quantity: '400 g' } as unknown as Product)).toBe('400 g');
		expect(formatBrandAndQuantity({ brands: '   ', quantity: '400 g' } as unknown as Product)).toBe(
			'400 g'
		);
	});

	it('returns an empty string when both are missing', () => {
		expect(formatBrandAndQuantity({} as unknown as Product)).toBe('');
	});
});

describe('getProductDisplayName', () => {
	it('returns the trimmed product name when present', () => {
		const product = { code: '3017620422003', product_name: '  Nutella  ' } as unknown as Product;

		expect(getProductDisplayName(product)).toBe('Nutella');
	});

	it('falls back to the barcode when product_name is missing or blank', () => {
		expect(getProductDisplayName({ code: '3017620422003' } as unknown as Product)).toBe(
			'3017620422003'
		);
		expect(
			getProductDisplayName({ code: '3017620422003', product_name: '   ' } as unknown as Product)
		).toBe('3017620422003');
	});
});

function productWithScore(scores: { nutriscore_grade?: string; ecoscore_grade?: string }): Product {
	return scores as unknown as Product;
}

describe('getScoreComparison', () => {
	it('ranks Green-Score a-plus as best over standard grades', () => {
		const products = [
			productWithScore({ ecoscore_grade: 'a-plus' }),
			productWithScore({ ecoscore_grade: 'a' }),
			productWithScore({ ecoscore_grade: 'c' })
		];

		expect(getScoreComparison('a-plus', products, 'ecoscore')).toEqual({
			isBest: true,
			isWorst: false
		});
		expect(getScoreComparison('a', products, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: false
		});
		expect(getScoreComparison('c', products, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: true
		});
	});

	it('ranks Green-Score when a product has grade f', () => {
		const products = [
			productWithScore({ ecoscore_grade: 'c' }),
			productWithScore({ ecoscore_grade: 'f' })
		];

		expect(getScoreComparison('c', products, 'ecoscore')).toEqual({
			isBest: true,
			isWorst: false
		});
		expect(getScoreComparison('f', products, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: true
		});
	});

	it('excludes not-applicable and unknown Green-Score grades from ranking', () => {
		const products = [
			productWithScore({ ecoscore_grade: 'not-applicable' }),
			productWithScore({ ecoscore_grade: 'unknown' }),
			productWithScore({ ecoscore_grade: 'c' }),
			productWithScore({ ecoscore_grade: 'a' })
		];

		expect(getScoreComparison('not-applicable', products, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: false
		});
		expect(getScoreComparison('unknown', products, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: false
		});
		expect(getScoreComparison('a', products, 'ecoscore')).toEqual({
			isBest: true,
			isWorst: false
		});
		expect(getScoreComparison('c', products, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: true
		});
	});

	it('excludes unknown and not-applicable Nutri-Score grades from ranking', () => {
		const products = [
			productWithScore({ nutriscore_grade: 'unknown' }),
			productWithScore({ nutriscore_grade: 'not-applicable' }),
			productWithScore({ nutriscore_grade: 'd' }),
			productWithScore({ nutriscore_grade: 'b' })
		];

		expect(getScoreComparison('unknown', products, 'nutriscore')).toEqual({
			isBest: false,
			isWorst: false
		});
		expect(getScoreComparison('b', products, 'nutriscore')).toEqual({
			isBest: true,
			isWorst: false
		});
		expect(getScoreComparison('d', products, 'nutriscore')).toEqual({
			isBest: false,
			isWorst: true
		});
	});

	it('returns false when fewer than two ranked grades exist', () => {
		const products = [
			productWithScore({ ecoscore_grade: 'a' }),
			productWithScore({ ecoscore_grade: 'not-applicable' })
		];

		expect(getScoreComparison('a', products, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: false
		});
		expect(getScoreComparison('not-applicable', products, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: false
		});
	});

	it('handles grades case-insensitively', () => {
		const products = [
			productWithScore({ ecoscore_grade: 'A-PLUS' }),
			productWithScore({ ecoscore_grade: 'B' })
		];

		expect(getScoreComparison('A-PLUS', products, 'ecoscore')).toEqual({
			isBest: true,
			isWorst: false
		});
	});

	it('does not rank when all ranked grades are equal', () => {
		const nutriscoreProducts = [
			productWithScore({ nutriscore_grade: 'e' }),
			productWithScore({ nutriscore_grade: 'e' })
		];
		const ecoscoreProducts = [
			productWithScore({ ecoscore_grade: 'c' }),
			productWithScore({ ecoscore_grade: 'c' }),
			productWithScore({ ecoscore_grade: 'not-applicable' })
		];

		expect(getScoreComparison('e', nutriscoreProducts, 'nutriscore')).toEqual({
			isBest: false,
			isWorst: false
		});
		expect(getScoreComparison('c', ecoscoreProducts, 'ecoscore')).toEqual({
			isBest: false,
			isWorst: false
		});
	});
});

describe('getNovaComparison', () => {
	function productWithNova(nova_group?: number): Product {
		return { nova_group } as Product;
	}

	const noRank = { isBest: false, isWorst: false };

	it('does not rank products when all NOVA groups are equal', () => {
		const products = [productWithNova(4), productWithNova(4)];

		expect(getNovaComparison(4, products)).toEqual(noRank);
	});

	it('ignores missing groups when checking for a tie', () => {
		const products = [productWithNova(1), productWithNova(), productWithNova(1)];

		expect(getNovaComparison(1, products)).toEqual(noRank);
	});

	it('does not rank a missing group or a single known group', () => {
		const products = [productWithNova(), productWithNova(3)];

		expect(getNovaComparison(undefined, products)).toEqual(noRank);
		expect(getNovaComparison(3, products)).toEqual(noRank);
	});

	it('keeps a shared best group when a higher group is present', () => {
		const products = [productWithNova(2), productWithNova(2), productWithNova(4)];

		expect(getNovaComparison(2, products)).toEqual({ isBest: true, isWorst: false });
		expect(getNovaComparison(4, products)).toEqual({ isBest: false, isWorst: true });
	});
});
