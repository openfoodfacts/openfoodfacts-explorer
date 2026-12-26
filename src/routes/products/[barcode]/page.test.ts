import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getProductV3 } = vi.hoisted(() => ({ getProductV3: vi.fn() }));

vi.mock('#lib/api.js', () => ({ createProductsApi: () => ({ getProductV3 }) }));
vi.mock('#lib/settings.js', () => ({ getLanguageCode: () => 'en' }));
vi.mock('#lib/i18n/index.js', () => ({ getLocale: () => 'en-US' }));
vi.mock('#lib/canonical/product.js', () => ({ productSeo: () => ({}) }));

import { load } from './+page';

describe('product page loader', () => {
	beforeEach(() => {
		getProductV3.mockReset();
	});

	const event = {
		fetch,
		params: { barcode: '03017620422003' },
		url: new URL('https://example.com/products/03017620422003')
	};
	const product = { code: '3017620422003', product_name: 'Nutella' };

	it.each([
		{ status: 'success', product },
		{
			status: 'success_with_warnings',
			product,
			warnings: [{ message: { id: 'different_normalized_product_code' } }]
		}
	])('returns the product when the status is $status', async (state) => {
		getProductV3.mockResolvedValue({ data: state });
		await expect(load(event as never)).resolves.toMatchObject({ state });
	});

	// The page relies on this: it renders the product without checking the status again
	it('rejects a failure instead of passing it to the page', async () => {
		getProductV3.mockResolvedValue({ data: { status: 'failure', errors: [] } });
		await expect(load(event as never)).rejects.toMatchObject({ status: 404 });
	});

	it.each([
		{ name: 'an unknown product', body: { result: { id: 'product_not_found' } }, status: 404 },
		{
			name: 'an invalid barcode',
			body: { errors: [{ message: { id: 'invalid_code' } }] },
			status: 400
		},
		{ name: 'any other API error', body: { errors: [] }, status: 500 },
		{ name: 'an empty response', body: undefined, status: 500 }
	])('answers $status for $name', async ({ body, status }) => {
		getProductV3.mockResolvedValue({ error: body });
		await expect(load(event as never)).rejects.toMatchObject({ status });
	});
});
