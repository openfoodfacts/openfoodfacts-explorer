import { describe, expect, it } from 'vitest';
import { defaultSortDirection, nextFacetSort, sortFacetTags, type FacetTag } from './facet-sort';

const sampleTags: FacetTag[] = [
	{ id: 'en:pasta', name: 'Pasta', known: 1, products: 1200 },
	{ id: 'en:apples', name: 'apples', known: 0, products: 500 },
	{ id: 'en:unknown-item', name: 'Mystery', known: -1, products: 500 },
	{ id: 'en:bread', name: 'Bread', known: 1, products: 3000 },
	{ id: 'en:epinards', name: 'Épinards', known: 0, products: 250 }
];

describe('defaultSortDirection', () => {
	it('sorts names ascending and numeric/known columns descending first', () => {
		expect(defaultSortDirection('name')).toBe('asc');
		expect(defaultSortDirection('known')).toBe('desc');
		expect(defaultSortDirection('products')).toBe('desc');
	});
});

describe('nextFacetSort', () => {
	it('activates a new column with its default direction', () => {
		expect(nextFacetSort(null, 'name')).toEqual({ column: 'name', direction: 'asc' });
		expect(nextFacetSort(null, 'products')).toEqual({ column: 'products', direction: 'desc' });
		expect(nextFacetSort({ column: 'name', direction: 'asc' }, 'known')).toEqual({
			column: 'known',
			direction: 'desc'
		});
	});

	it('toggles direction when clicking the active column again', () => {
		expect(nextFacetSort({ column: 'name', direction: 'asc' }, 'name')).toEqual({
			column: 'name',
			direction: 'desc'
		});
		expect(nextFacetSort({ column: 'products', direction: 'desc' }, 'products')).toEqual({
			column: 'products',
			direction: 'asc'
		});
	});
});

describe('sortFacetTags', () => {
	it('preserves input order when no sort is active and does not mutate input', () => {
		const snapshot = [...sampleTags];
		const result = sortFacetTags(sampleTags, null, 'en');
		expect(result).toEqual(sampleTags);
		expect(result).not.toBe(sampleTags);
		expect(sampleTags).toEqual(snapshot);
	});

	it('sorts by name case- and accent-insensitively in both directions', () => {
		expect(
			sortFacetTags(sampleTags, { column: 'name', direction: 'asc' }, 'en').map((t) => t.id)
		).toEqual(['en:apples', 'en:bread', 'en:epinards', 'en:unknown-item', 'en:pasta']);
		expect(
			sortFacetTags(sampleTags, { column: 'name', direction: 'desc' }, 'en').map((t) => t.id)
		).toEqual(['en:pasta', 'en:unknown-item', 'en:epinards', 'en:bread', 'en:apples']);
	});

	it('sorts by products count and breaks ties by name ascending', () => {
		expect(
			sortFacetTags(sampleTags, { column: 'products', direction: 'desc' }, 'en').map((t) => t.id)
		).toEqual(['en:bread', 'en:pasta', 'en:apples', 'en:unknown-item', 'en:epinards']);
		expect(
			sortFacetTags(sampleTags, { column: 'products', direction: 'asc' }, 'en').map((t) => t.id)
		).toEqual(['en:epinards', 'en:apples', 'en:unknown-item', 'en:pasta', 'en:bread']);
	});

	it('sorts by known status while keeping unavailable (-1) entries last', () => {
		expect(
			sortFacetTags(sampleTags, { column: 'known', direction: 'desc' }, 'en').map((t) => t.id)
		).toEqual(['en:bread', 'en:pasta', 'en:apples', 'en:epinards', 'en:unknown-item']);
		expect(
			sortFacetTags(sampleTags, { column: 'known', direction: 'asc' }, 'en').map((t) => t.id)
		).toEqual(['en:apples', 'en:epinards', 'en:bread', 'en:pasta', 'en:unknown-item']);
	});

	it('breaks ties on identical names using id deterministically', () => {
		const dupes: FacetTag[] = [
			{ id: 'fr:bio', name: 'Bio', known: 1, products: 10 },
			{ id: 'en:bio', name: 'Bio', known: 1, products: 10 }
		];
		expect(
			sortFacetTags(dupes, { column: 'name', direction: 'asc' }, 'en').map((t) => t.id)
		).toEqual(['en:bio', 'fr:bio']);
	});
});
