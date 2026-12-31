import { describe, expect, it } from 'vitest';
import { getWebsiteFlavorFromParam, toWebsiteFlavor } from './flavor';

describe('toWebsiteFlavor', () => {
	it('maps known product types to their website flavor', () => {
		expect(toWebsiteFlavor('food')).toBe('food');
		expect(toWebsiteFlavor('beauty')).toBe('beauty');
		expect(toWebsiteFlavor('petfood')).toBe('petfood');
		expect(toWebsiteFlavor('product')).toBe('product');
	});

	it('falls back to food for unknown or empty product types', () => {
		expect(toWebsiteFlavor('unknown')).toBe('food');
		expect(toWebsiteFlavor('all')).toBe('food');
		expect(toWebsiteFlavor('')).toBe('food');
	});

	it('falls back to food for names inherited from Object.prototype', () => {
		expect(toWebsiteFlavor('constructor')).toBe('food');
		expect(toWebsiteFlavor('__proto__')).toBe('food');
	});

	it('maps Open X Facts aliases to website flavors', () => {
		expect(toWebsiteFlavor('off')).toBe('food');
		expect(toWebsiteFlavor('obf')).toBe('beauty');
		expect(toWebsiteFlavor('opff')).toBe('petfood');
		expect(toWebsiteFlavor('opf')).toBe('product');
	});

	it('returns no flavor for an unknown query parameter', () => {
		expect(getWebsiteFlavorFromParam(null)).toBeUndefined();
		expect(getWebsiteFlavorFromParam('unknown')).toBeUndefined();
		expect(getWebsiteFlavorFromParam(' OBF ')).toBe('beauty');
	});

	it('returns no flavor for names inherited from Object.prototype', () => {
		expect(getWebsiteFlavorFromParam('constructor')).toBeUndefined();
		expect(getWebsiteFlavorFromParam('__proto__')).toBeUndefined();
	});
});
