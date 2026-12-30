import { describe, expect, it } from 'vitest';
import { isHttpUrl, requireInt } from './utils';

describe('requireInt', () => {
	const invalidPage = () => {
		throw new Error('Invalid page number');
	};

	it.each([
		['2', 2],
		['005', 5],
		[' +3 ', 3]
	])('parses the complete integer %j', (input, expected) => {
		expect(requireInt(input, invalidPage)).toBe(expected);
	});

	it.each([null, '', '2.5', '3items', '2e3', '9007199254740993'])(
		'rejects invalid or unsafe integers: %j',
		(input) => {
			expect(() => requireInt(input, invalidPage)).toThrow('Invalid page number');
		}
	);
});

describe('isHttpUrl', () => {
	it('accepts http and https links', () => {
		expect(isHttpUrl('https://world.openfoodfacts.org/editor/foo')).toBe(true);
		expect(isHttpUrl('http://example.org')).toBe(true);
		expect(isHttpUrl('HTTPS://example.org')).toBe(true);
	});

	it('rejects other schemes, relative links and missing values', () => {
		expect(isHttpUrl('javascript:alert(1)')).toBe(false);
		expect(isHttpUrl('data:text/html,hi')).toBe(false);
		expect(isHttpUrl('/product/123')).toBe(false);
		expect(isHttpUrl('http:example.org')).toBe(false);
		expect(isHttpUrl('https://')).toBe(false);
		expect(isHttpUrl('http:// foo')).toBe(false);
		expect(isHttpUrl('')).toBe(false);
		expect(isHttpUrl(undefined)).toBe(false);
	});
});
