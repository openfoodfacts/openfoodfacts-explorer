import { describe, expect, it } from 'vitest';
import { matchesSearch } from './search.js';

describe('matchesSearch', () => {
	it('finds a key when the query has a space instead of an underscore', () => {
		expect(matchesSearch('conservation:shelf_life', 'shelf life')).toBe(true);
		expect(matchesSearch('storage_conditions:fr', 'storage conditions')).toBe(true);
	});

	it('still finds a key by its exact name', () => {
		expect(matchesSearch('conservation:shelf_life', 'shelf_life')).toBe(true);
		expect(matchesSearch('conservation:shelf_life', 'conservation:shelf')).toBe(true);
	});

	it('ignores upper and lower case', () => {
		expect(matchesSearch('packaging:has_character', 'Has Character')).toBe(true);
	});

	it('does not find a key with other words', () => {
		expect(matchesSearch('conservation:shelf_life', 'shelf date')).toBe(false);
	});
});
