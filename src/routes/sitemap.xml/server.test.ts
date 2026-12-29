import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

afterEach(() => {
	vi.useRealTimers();
	vi.doUnmock('$app/env/public');
	vi.resetModules();
});

async function get(
	target: string,
	fetch = vi.fn(),
	searchBaseUrl = 'https://search.example.org'
) {
	vi.doMock('$app/env/public', () => ({
		ORIGIN: 'https://explorer.example.org',
		PUBLIC_SEARCH_BASE_URL: searchBaseUrl,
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
		expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
		expect(response.headers.get('cache-control')).toBe('public, max-age=86400');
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

	it('rebuilds after a day', async () => {
		const fetch = vi.fn(async () => Response.json({ hits: [{ code: '3017620422003' }] }));
		await get('explorer', fetch);
		vi.useFakeTimers();
		vi.setSystemTime(Date.now() + 86_400_001);
		const { GET } = await import('./+server.js');
		await GET({ fetch } as unknown as Parameters<typeof GET>[0]);
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('shares one build between concurrent requests', async () => {
		const fetch = vi.fn(async () => Response.json({ hits: [{ code: '3017620422003' }] }));
		await Promise.all([get('explorer', fetch), get('explorer', fetch)]);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('retries after a failed build', async () => {
		const fetch = vi.fn(async () => new Response(null, { status: 500 }));
		await expect(get('explorer', fetch)).rejects.toMatchObject({ status: 502 });
		vi.useFakeTimers();
		vi.setSystemTime(Date.now() + 61_000);
		const { GET } = await import('./+server.js');
		await expect(GET({ fetch } as unknown as Parameters<typeof GET>[0])).rejects.toMatchObject({
			status: 502
		});
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it.each([
		[
			'before the headers',
			// Never settles, even when cancelled
			(cancel: () => void) => (request: Request) => {
				request.signal.addEventListener('abort', cancel);
				return new Promise(() => {});
			}
		],
		[
			'during the body',
			(cancel: () => void) => async () => new Response(new ReadableStream({ cancel }))
		]
	])('cancels a request that hangs %s and retries later', async (_, hang) => {
		const cancel = vi.fn();
		const timeout = new AbortController();
		const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal);
		onTestFinished(() => timeoutSpy.mockRestore());
		const fetch = vi
			.fn()
			.mockImplementationOnce(hang(cancel))
			.mockImplementation(async () => Response.json({ hits: [{ code: '3017620422003' }] }));
		const hanging = expect(get('explorer', fetch)).rejects.toMatchObject({ status: 502 });
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
		timeout.abort(new DOMException('timed out', 'TimeoutError'));
		await hanging;
		await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
		expect(timeoutSpy).toHaveBeenCalledWith(30_000);

		vi.useFakeTimers();
		vi.setSystemTime(Date.now() + 61_000);
		const response = await get('explorer', fetch);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(await response.text()).toContain('/world-en/products/3017620422003');
	});

	it('leaves no unhandled timeout when the search URL is missing', async () => {
		const timeout = new AbortController();
		const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal);
		const unhandled = vi.fn();
		process.on('unhandledRejection', unhandled);
		onTestFinished(() => {
			timeoutSpy.mockRestore();
			process.off('unhandledRejection', unhandled);
		});
		await expect(get('explorer', vi.fn(), '')).rejects.toMatchObject({ status: 502 });
		timeout.abort(new DOMException('timed out', 'TimeoutError'));
		await new Promise((resolve) => setTimeout(resolve));
		expect(unhandled).not.toHaveBeenCalled();
	});

	it('does not publish a sitemap without products', async () => {
		const fetch = vi.fn(async () => Response.json({ hits: [] }));
		await expect(get('explorer', fetch)).rejects.toMatchObject({ status: 502 });
		// Nothing was cached, so a request after the cooldown tries again
		vi.useFakeTimers();
		vi.setSystemTime(Date.now() + 61_000);
		const { GET } = await import('./+server.js');
		await expect(GET({ fetch } as unknown as Parameters<typeof GET>[0])).rejects.toMatchObject({
			status: 502
		});
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('keeps hostile codes from breaking the XML', async () => {
		const evil = ['1&2', '1<x>2', '1"2', "1'2", '1]]>2'];
		const fetch = vi.fn(async () => Response.json({ hits: evil.map((code) => ({ code })) }));
		const body = await (await get('explorer', fetch)).text();
		// Only our own markup may appear: urlset, url and loc
		const tags = [...body.matchAll(/<\/?([a-z?]+)/gi)].map((m) => m[1]);
		expect(new Set(tags)).toEqual(new Set(['?xml', 'urlset', 'url', 'loc']));
		expect(body).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
	});

	it('skips records without a code', async () => {
		const fetch = vi.fn(async () =>
			Response.json({ hits: [{ code: '3017620422003' }, {}, { code: '' }] })
		);
		const body = await (await get('explorer', fetch)).text();
		expect(body).toContain('/world-en/products/3017620422003');
		expect(body).not.toContain('undefined');
		expect(body.match(/<loc>/g)).toHaveLength(2);
	});

	it('serves the last good sitemap when a refresh fails', async () => {
		const fetch = vi
			.fn()
			.mockImplementationOnce(async () => Response.json({ hits: [{ code: '3017620422003' }] }))
			.mockImplementation(async () => new Response(null, { status: 500 }));
		await get('explorer', fetch);
		vi.useFakeTimers();
		vi.setSystemTime(Date.now() + 86_400_001);
		const { GET } = await import('./+server.js');
		const response = await GET({ fetch } as unknown as Parameters<typeof GET>[0]);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(await response.text()).toContain('/world-en/products/3017620422003');
		expect(response.headers.get('cache-control')).toBe('public, max-age=300');
	});

	it('does not query the Search API again during the cooldown after a failure', async () => {
		const fetch = vi.fn(async () => new Response(null, { status: 500 }));
		await expect(get('explorer', fetch)).rejects.toMatchObject({ status: 502 });
		const { GET } = await import('./+server.js');
		await expect(GET({ fetch } as unknown as Parameters<typeof GET>[0])).rejects.toMatchObject({
			status: 502
		});
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('serves the last good sitemap during the cooldown without querying', async () => {
		const fetch = vi
			.fn()
			.mockImplementationOnce(async () => Response.json({ hits: [{ code: '3017620422003' }] }))
			.mockImplementation(async () => new Response(null, { status: 500 }));
		await get('explorer', fetch);
		vi.useFakeTimers();
		vi.setSystemTime(Date.now() + 86_400_001);
		const { GET } = await import('./+server.js');
		await GET({ fetch } as unknown as Parameters<typeof GET>[0]);
		const response = await GET({ fetch } as unknown as Parameters<typeof GET>[0]);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(await response.text()).toContain('/world-en/products/3017620422003');
	});

	it('is not served while canonicals point to Product Opener', async () => {
		await expect(get('product-opener')).rejects.toMatchObject({ status: 404 });
	});
});
