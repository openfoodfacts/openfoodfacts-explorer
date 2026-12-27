import { beforeEach, describe, expect, it, vi } from 'vitest';

const { compatSearch, getAttributeGroups, getBulkProductCardsAndAttributes } = vi.hoisted(() => ({
	compatSearch: vi.fn(),
	getAttributeGroups: vi.fn().mockResolvedValue({ data: [] }),
	getBulkProductCardsAndAttributes: vi
		.fn()
		.mockResolvedValue({ cardsByCode: {}, attributesByCode: {} })
}));

vi.mock('#lib/api/search.js', () => ({ compatSearch }));
vi.mock('#lib/api/product.js', () => ({ createProductsApi: () => ({ getAttributeGroups }) }));
vi.mock('#lib/api/prices.js', () => ({
	isConfigured: () => false,
	createPricesApi: vi.fn()
}));
vi.mock('#lib/api/bulk-product-details.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api/bulk-product-details.js')>();
	return { ...actual, getBulkProductCardsAndAttributes };
});

import { load } from './+page';

function makeEvent(search: string) {
	return {
		fetch,
		url: new URL(`https://example.com/world-en/search?${search}`)
	} as unknown as Parameters<typeof load>[0];
}

function mockSearchResponse(page: number, pageSize = 24, hits: Array<{ code: string }> = []) {
	compatSearch.mockResolvedValue({
		data: {
			hits,
			count: 50000,
			page,
			page_count: Math.ceil(50000 / pageSize),
			page_size: pageSize
		}
	});
}

describe('search page loader', () => {
	beforeEach(() => {
		compatSearch.mockReset();
		getAttributeGroups.mockClear();
		getBulkProductCardsAndAttributes.mockClear();
	});

	it.each([
		['non-integer page', 'q=chocolate&page=abc'],
		['decimal page', 'q=chocolate&page=1.5'],
		['zero page', 'q=chocolate&page=0'],
		['negative page', 'q=chocolate&page=-1'],
		['non-integer page_size', 'q=chocolate&page_size=abc'],
		['zero page_size', 'q=chocolate&page_size=0'],
		['negative page_size', 'q=chocolate&page_size=-1']
	])('returns 400 for %s (%s)', async (_label, search) => {
		await expect(load(makeEvent(search))).rejects.toMatchObject({ status: 400 });
		expect(compatSearch).not.toHaveBeenCalled();
	});

	it('defaults empty page to 1 and empty page_size to 24', async () => {
		mockSearchResponse(1, 24);
		await load(makeEvent('q=chocolate&page='));
		expect(compatSearch).toHaveBeenLastCalledWith(
			fetch,
			expect.objectContaining({ page: 1, page_size: 24 })
		);

		mockSearchResponse(1, 24);
		await load(makeEvent('q=chocolate&page_size='));
		expect(compatSearch).toHaveBeenLastCalledWith(
			fetch,
			expect.objectContaining({ page: 1, page_size: 24 })
		);
	});

	it('clamps page_size above MAX_PRODUCTS_PER_REQUEST to 100', async () => {
		mockSearchResponse(1, 100);
		await load(makeEvent('q=chocolate&page_size=101'));

		expect(compatSearch).toHaveBeenCalledWith(
			fetch,
			expect.objectContaining({ page: 1, page_size: 100 })
		);
	});

	it('redirects a valid EAN-13 query to its product page', async () => {
		await expect(load(makeEvent('q=5000159484695'))).rejects.toMatchObject({
			status: 308,
			location: '/world-en/products/5000159484695'
		});
		expect(compatSearch).not.toHaveBeenCalled();
	});

	it('searches for 13 digits with a wrong check digit', async () => {
		mockSearchResponse(1);
		await load(makeEvent('q=5000159484690'));

		expect(compatSearch).toHaveBeenCalledWith(
			fetch,
			expect.objectContaining({ q: '5000159484690' })
		);
	});

	it('redirects a valid 12-digit UPC-A query to its 13-digit product page', async () => {
		await expect(load(makeEvent('q=049000028911'))).rejects.toMatchObject({
			status: 308,
			location: '/world-en/products/0049000028911'
		});
		expect(compatSearch).not.toHaveBeenCalled();
	});

	it('searches for 12 digits with a wrong checksum', async () => {
		mockSearchResponse(1);
		await load(makeEvent('q=049000028912'));

		expect(compatSearch).toHaveBeenCalledWith(
			fetch,
			expect.objectContaining({ q: '049000028912' })
		);
	});

	it('searches for a GS1 Digital Link URL containing a UPC-A', async () => {
		const digitalLink = 'https://example.com/01/049000028911';
		mockSearchResponse(1);
		await load(makeEvent(`q=${encodeURIComponent(digitalLink)}`));

		expect(compatSearch).toHaveBeenCalledWith(fetch, expect.objectContaining({ q: digitalLink }));
	});

	it('forwards sort_by values outside SORT_OPTIONS as-is', async () => {
		mockSearchResponse(1);
		await load(makeEvent('q=chocolate&sort_by=nutriscore_score'));

		expect(compatSearch).toHaveBeenCalledWith(
			fetch,
			expect.objectContaining({ sort_by: 'nutriscore_score' })
		);
	});
});
