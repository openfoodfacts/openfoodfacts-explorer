import { describe, expect, it } from 'vitest';
import { getRevisionFromUrl } from './revision-link';

describe('getRevisionFromUrl', () => {
	it('reads the code and revision', () => {
		const url = 'https://world.openfoodfacts.org/product/3017620422003/nutella-ferrero?rev=12';
		expect(getRevisionFromUrl(url)).toEqual({ code: '3017620422003', rev: '12' });
	});

	it('works without a product slug', () => {
		const url = 'https://world.openfoodfacts.org/product/3017620422003?rev=3';
		expect(getRevisionFromUrl(url)).toEqual({ code: '3017620422003', rev: '3' });
	});

	it('works with a translated product path', () => {
		const url = 'https://fr.openfoodfacts.org/produit/3017620422003/nutella?rev=12';
		expect(getRevisionFromUrl(url)).toEqual({ code: '3017620422003', rev: '12' });
	});

	it('returns null for a link without a revision', () => {
		const url = 'https://world.openfoodfacts.org/product/3017620422003/nutella-ferrero';
		expect(getRevisionFromUrl(url)).toBeNull();
	});

	it('returns null for a link that is not a product', () => {
		const url = 'https://world.openfoodfacts.org/editor/stephane?rev=1';
		expect(getRevisionFromUrl(url)).toBeNull();
	});

	it('returns null for text that is not a link', () => {
		expect(getRevisionFromUrl('not a link')).toBeNull();
	});
});
