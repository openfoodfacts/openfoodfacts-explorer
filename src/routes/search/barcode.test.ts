import { describe, expect, it } from 'vitest';
import { _normalizeBarcodeQuery } from './+page';

describe('normalizeBarcodeQuery', () => {
	it('prefixes a valid 12-digit UPC-A with a leading zero', () => {
		expect(_normalizeBarcodeQuery('049000028911')).toBe('0049000028911');
	});

	it('trims whitespace around a valid 12-digit UPC-A', () => {
		expect(_normalizeBarcodeQuery(' 049000028911 ')).toBe('0049000028911');
	});

	it('returns null for a valid 13-digit EAN', () => {
		expect(_normalizeBarcodeQuery('3123456789019')).toBeNull();
	});

	it('returns null for an 8-digit GTIN-8', () => {
		expect(_normalizeBarcodeQuery('96385074')).toBeNull();
	});

	it('returns null for a 14-digit GTIN', () => {
		expect(_normalizeBarcodeQuery('00012345678905')).toBeNull();
	});

	it('returns null for 5-7 digit store codes', () => {
		expect(_normalizeBarcodeQuery('12345')).toBeNull();
		expect(_normalizeBarcodeQuery('1234567')).toBeNull();
	});

	it('returns null for a 12-digit code with an invalid checksum', () => {
		expect(_normalizeBarcodeQuery('049000028912')).toBeNull();
	});

	it('returns null for a GS1 Digital Link URL containing a 12-digit UPC-A', () => {
		expect(_normalizeBarcodeQuery('https://example.com/01/049000028911')).toBeNull();
	});
});
