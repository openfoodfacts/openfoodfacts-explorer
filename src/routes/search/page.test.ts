import { describe, expect, it, vi } from 'vitest';
import { load } from './+page';

vi.mock('#lib/api/search.js', () => ({ compatSearch: vi.fn() }));
vi.mock('#lib/api/product.js', () => ({ createProductsApi: vi.fn() }));
vi.mock('#lib/api/prices.js', () => ({ createPricesApi: vi.fn(), isConfigured: () => false }));
vi.mock('#lib/api/bulk-product-details.js', () => ({
	getBulkProductCardsAndAttributes: vi.fn(),
	MAX_PRODUCTS_PER_REQUEST: 24
}));

function loadSearch(url: string) {
	return load({ fetch, url: new URL(url) } as unknown as Parameters<typeof load>[0]);
}

describe('Search page loader', () => {
	it.each([
		['http://localhost/search', '/explore'],
		['http://localhost/search?q=', '/explore'],
		['http://localhost/world-en/search?q=', '/world-en/explore']
	])('redirects %s to the explore page when there is no query', async (url, location) => {
		await expect(loadSearch(url)).rejects.toMatchObject({ status: 307, location });
	});
});
