import { describe, expect, it } from 'vitest';
import { getFlagEmoji, getGs1Allocation } from './gs1-prefixes';

describe('getGs1Allocation()', () => {
	it('prefers the most specific matching prefix', () => {
		expect(getGs1Allocation('3017620422003')).toMatchObject({
			name: 'France and Monaco',
			code: 'FR-MC'
		});
	});

	it.each([
		['03017620422003', 'FR-MC'],
		['13017620422000', 'FR-MC'],
		['26901234567896', 'CN'],
		['00012345678905', 'US-CA']
	])('looks up the GS1 prefix after the indicator or padding digit in %s', (barcode, code) => {
		expect(getGs1Allocation(barcode).code).toBe(code);
	});

	it('supports shorter GS1 prefixes', () => {
		expect(getGs1Allocation('4006381333931')).toMatchObject({ name: 'Germany', code: 'DE' });
		expect(getGs1Allocation('023456789012')).toMatchObject({
			name: 'USA and Canada',
			code: 'US-CA'
		});
	});

	it('returns an unknown allocation when no prefix matches', () => {
		expect(getGs1Allocation('9999999999999')).toEqual({ name: 'Unknown', prefixes: [], code: '' });
	});

	it.each([
		'0690000000000',
		'0300000000000',
		'0500000000000',
		'0730000000000',
		'0012345678905',
		'012345678905'
	])('preserves leading zeros in zero-padded UPC-A barcodes: %s', (barcode) => {
		expect(getGs1Allocation(barcode)).toMatchObject({
			name: 'USA and Canada',
			code: 'US-CA'
		});
	});

	it('does not match longer prefixes against shorter allocations with different lengths', () => {
		expect(getGs1Allocation('0690000000000').name).not.toBe('China');
		expect(getGs1Allocation('0300000000000').name).not.toBe('France and Monaco');
		expect(getGs1Allocation('0500000000000').name).not.toBe('United Kingdom');
		expect(getGs1Allocation('0730000000000').name).not.toBe('Sweden');
	});

	it('matches non-zero-padded allocations of each prefix length', () => {
		expect(getGs1Allocation('3017620422003')).toMatchObject({
			name: 'France and Monaco',
			code: 'FR-MC'
		});
		expect(getGs1Allocation('4006381333931')).toMatchObject({ name: 'Germany', code: 'DE' });
		expect(getGs1Allocation('6901234567892')).toMatchObject({ name: 'China', code: 'CN' });
	});
});

describe('getFlagEmoji()', () => {
	it('renders flags for combined allocations', () => {
		expect(getFlagEmoji('FR-MC')).toBe('🇫🇷🇲🇨');
	});
});
