import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProductsApi } from '#lib/api.js';
import { load } from './+page';

vi.mock('#lib/const.js', () => ({ API_HOST: 'https://configured-food.example' }));
vi.mock('#lib/api.js', () => ({
	createProductsApi: vi.fn(() => ({ getFacet: async () => ({ count: 12 }) }))
}));

describe('landing-page product totals', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it.each([
		['?flavor=obf', 'https://world.openbeautyfacts.org', 65000],
		['?flavor=petfood', 'https://world.openpetfoodfacts.org', 3000],
		['?flavor=opf', 'https://world.openproductsfacts.org', 9000],
		['?flavor=off', 'https://configured-food.example', 4000000],
		['?flavor=unknown', 'https://configured-food.example', 4000000],
		['?flavor=constructor', 'https://configured-food.example', 4000000],
		['?flavor=__proto__', 'https://configured-food.example', 4000000],
		['', 'https://configured-food.example', 4000000]
	])('loads the product total from the correct host for %s', async (query, host, count) => {
		const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ count }));
		const result = await load({
			fetch,
			url: new URL(`https://explorer.example/world-en${query}`)
		} as unknown as Parameters<typeof load>[0]);

		if (!result) throw new Error('Expected landing-page data');
		await expect(result.productCount).resolves.toBe(count);
		await expect(result.contributorCount).resolves.toBe(12);
		expect(createProductsApi).toHaveBeenLastCalledWith(fetch, host);
		expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL('/.json', host));
	});
});
