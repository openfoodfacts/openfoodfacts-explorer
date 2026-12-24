import { describe, expect, it } from 'vitest';
import { isFacetListPath, isFacetValuePath } from './params';

describe('isFacetListPath', () => {
	it.each(['brands', 'brands/ferrero/categories'])('matches %s', (param) => {
		expect(isFacetListPath(param)).toBe(true);
	});

	it.each(['', 'brands/ferrero', 'brands//categories'])('does not match "%s"', (param) => {
		expect(isFacetListPath(param)).toBe(false);
	});
});

describe('isFacetValuePath', () => {
	it.each(['brands/ferrero', 'brands/ferrero/categories/en:spreads'])('matches %s', (param) => {
		expect(isFacetValuePath(param)).toBe(true);
	});

	it.each(['', 'brands', 'brands/ferrero/categories', 'brands//categories/en:spreads'])(
		'does not match "%s"',
		(param) => {
			expect(isFacetValuePath(param)).toBe(false);
		}
	);
});
