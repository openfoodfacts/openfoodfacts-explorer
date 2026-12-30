import { describe, expect, it } from 'vitest';

import { sortKeys } from './sortKeys.js';

describe('Folksonomy key ordering', () => {
	const keys = [
		{ k: 'z:pack', count: 20, values: 1 },
		{ k: 'a:lid', count: 2, values: 2 },
		{ k: 'b:cap', count: 20, values: 3 }
	];

	it('sorts by name without mutating the input', () => {
		const original = [...keys];
		expect(sortKeys(keys, 'name')).toEqual([keys[1], keys[2], keys[0]]);
		expect(keys).toEqual(original);
	});

	it('ranks usage across prefixes and breaks ties by name', () => {
		expect(sortKeys(keys, 'count')).toEqual([keys[2], keys[0], keys[1]]);
	});

	it('ranks distinct values independently of usage', () => {
		expect(sortKeys(keys, 'values')).toEqual([keys[2], keys[1], keys[0]]);
	});

	it('treats missing counts as zero', () => {
		const missing = [{ k: 'b' }, { k: 'a', count: null }, { k: 'c', count: 1 }];
		expect(sortKeys(missing, 'count').map((key) => key.k)).toEqual(['c', 'a', 'b']);
	});
});
