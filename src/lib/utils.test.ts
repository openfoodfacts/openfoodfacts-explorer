import { describe, expect, it } from 'vitest';
import { isHttpUrl, requireInt } from './utils';

describe('isHttpUrl', () => {
	it('accepts http and https links', () => {
		expect(isHttpUrl('https://world.openfoodfacts.org/editor/foo')).toBe(true);
		expect(isHttpUrl('http://example.org')).toBe(true);
	});

	it('rejects other schemes, relative links and missing values', () => {
		expect(isHttpUrl('javascript:alert(1)')).toBe(false);
		expect(isHttpUrl('data:text/html,hi')).toBe(false);
		expect(isHttpUrl('/product/123')).toBe(false);
		expect(isHttpUrl('')).toBe(false);
		expect(isHttpUrl(undefined)).toBe(false);
	});
});

describe('requireInt', () => {
	const fail = (): never => {
		throw new Error('invalid');
	};

	it('parses valid integer strings', () => {
		expect(requireInt('1', fail)).toBe(1);
		expect(requireInt(' 42 ', fail)).toBe(42);
		expect(requireInt('-5', fail)).toBe(-5);
	});

	it('rejects null, empty, trailing garbage, floats, and unsafe integers', () => {
		expect(() => requireInt(null, fail)).toThrow('invalid');
		expect(() => requireInt('', fail)).toThrow('invalid');
		expect(() => requireInt('   ', fail)).toThrow('invalid');
		expect(() => requireInt('1abc', fail)).toThrow('invalid');
		expect(() => requireInt('1.5', fail)).toThrow('invalid');
		expect(() => requireInt('1e2', fail)).toThrow('invalid');
		expect(() => requireInt('999999999999999999999', fail)).toThrow('invalid');
	});
});
