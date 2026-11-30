import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
	vi.doUnmock('$app/env/public');
	vi.resetModules();
});

async function get(target: string, fetch = vi.fn()) {
	vi.doMock('$app/env/public', () => ({
		ORIGIN: 'https://explorer.example.org',
		PUBLIC_SEARCH_BASE_URL: 'https://search.example.org',
		SEO_CANONICAL_TARGET: target
	}));
	const { GET } = await import('./+server.js');
	return GET({ fetch } as unknown as Parameters<typeof GET>[0]);
}

describe('sitemap.xml', () => {
	it('lists the home page and the most scanned products', async () => {
		const fetch = vi.fn(async () => Response.json({ hits: [{ code: '3017620422003' }] }));
		const response = await get('explorer', fetch);
		const body = await response.text();

		const request = new URL((fetch.mock.calls[0] as unknown as [Request])[0].url);
		expect(request.searchParams.get('sort_by')).toBe('-unique_scans_n');
		expect(request.searchParams.get('page_size')).toBe('10000');
		expect(response.headers.get('content-type')).toBe('application/xml');
		expect(body).toContain('<loc>https://explorer.example.org/world-en</loc>');
		expect(body).toContain(
			'<loc>https://explorer.example.org/world-en/products/3017620422003</loc>'
		);
	});

	it('reuses the built sitemap for later requests', async () => {
		const fetch = vi.fn(async () => Response.json({ hits: [{ code: '3017620422003' }] }));
		await get('explorer', fetch);
		const { GET } = await import('./+server.js');
		await GET({ fetch } as unknown as Parameters<typeof GET>[0]);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('is not served while canonicals point to Product Opener', async () => {
		await expect(get('product-opener')).rejects.toMatchObject({ status: 404 });
	});
});
