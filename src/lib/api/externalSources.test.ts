import { describe, expect, it, vi } from 'vitest';
import {
	expandExternalSourceUrl,
	getExternalKnowledgePanelRequests,
	getExternalSources,
	isExternalSourceEligible,
	isExternalSourceInScope,
	type ExternalSource
} from './externalSources';

const source = (overrides: Partial<ExternalSource> = {}): ExternalSource => ({
	id: 'source',
	name: 'Source',
	knowledge_panel_url: 'https://provider.example/$code?lang=$lc&country=$cc',
	section: 'external',
	scope: 'public',
	...overrides
});

const productContext = {
	code: '5000326011242',
	lc: 'en',
	cc: 'world',
	productType: 'food',
	categories: ['en:eggs']
};

/** Serves `sources` as the source list and answers every other URL as the provider would. */
function fakeFetch(sources: ExternalSource[]) {
	return vi.fn(async (input: RequestInfo | URL) => {
		const url = input instanceof Request ? input.url : String(input);
		if (url.includes('/api/v3/external_sources')) {
			return Response.json({ external_sources: sources });
		}

		return Response.json({
			panels: {
				root: {
					elements: [],
					type: 'root'
				}
			}
		});
	});
}

function providerCalls(fetch: ReturnType<typeof fakeFetch>) {
	return fetch.mock.calls
		.map(([input]) => (input instanceof Request ? input.url : String(input)))
		.filter((url) => url.startsWith('https://provider.example'));
}

describe('external knowledge panel sources', () => {
	it.each(['fr', 'de'])('requests source metadata in %s', async (lc) => {
		const fetch = vi.fn(async (input: RequestInfo | URL) => {
			const url = new URL(input instanceof Request ? input.url : String(input));
			if (url.pathname === '/api/v3/external_sources') {
				return Response.json({ external_sources: [source({ name: `Source ${lc}` })] });
			}
			return Response.json({ panels: {} });
		});

		const { requests } = await getExternalKnowledgePanelRequests(fetch, {
			code: '123',
			lc,
			cc: 'world',
			categories: []
		});
		const metadataRequest = fetch.mock.calls[0][0];
		const url = new URL(
			metadataRequest instanceof Request ? metadataRequest.url : String(metadataRequest)
		);
		expect(url.searchParams.get('lc')).toBe(lc);
		expect(requests[0].source.name).toBe(`Source ${lc}`);
		// Only the metadata request: providers wait for load().
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('expands and encodes all documented URL variables', () => {
		expect(
			expandExternalSourceUrl('https://example.test/$code/$lc/$cc', {
				code: '123/456',
				lc: 'en-US',
				cc: 'world wide'
			})
		).toBe('https://example.test/123%2F456/en-US/world%20wide');
	});

	it('matches category, country, language and product type filters', () => {
		expect(
			isExternalSourceEligible(
				source({
					filters: {
						categories: ['en:snacks'],
						countries: ['de'],
						languages: ['de'],
						product_types: ['food']
					}
				}),
				{
					cc: 'de',
					lc: 'de',
					productType: 'food',
					categories: ['en:snacks', 'en:foods']
				}
			)
		).toBe(true);

		expect(
			isExternalSourceEligible(source({ filters: { countries: ['fr'] } }), {
				cc: 'de',
				lc: 'de',
				productType: 'food',
				categories: []
			})
		).toBe(false);
	});

	it('does not expose private sources without an explicit scope grant', () => {
		const context = { cc: 'world', lc: 'en', categories: [] };
		expect(isExternalSourceEligible(source({ scope: 'moderators' }), context)).toBe(false);
		expect(
			isExternalSourceEligible(source({ scope: 'moderators', user_in_scope: true }), context)
		).toBe(true);
	});

	it('only puts public sources and granted restricted sources in scope', () => {
		expect(isExternalSourceInScope(source({ scope: undefined }))).toBe(true);
		expect(isExternalSourceInScope(source({ scope: 'public' }))).toBe(true);
		expect(isExternalSourceInScope(source({ scope: 'moderators' }))).toBe(false);
		expect(isExternalSourceInScope(source({ scope: 'users', user_in_scope: true }))).toBe(true);
	});

	it('accepts the panels response returned by external providers', async () => {
		const { requests } = await getExternalKnowledgePanelRequests(
			fakeFetch([source()]),
			productContext
		);

		expect(requests).toHaveLength(1);
		const result = await requests[0].load();
		expect(result?.knowledgePanels).toHaveProperty('root');
	});

	it('does not contact the provider until load() is called', async () => {
		const fetch = fakeFetch([source()]);
		const { requests } = await getExternalKnowledgePanelRequests(fetch, productContext);

		expect(requests).toHaveLength(1);
		expect(providerCalls(fetch)).toHaveLength(0);

		const first = requests[0].load();
		const second = requests[0].load();
		expect(second).toBe(first);
		await first;
		expect(providerCalls(fetch)).toHaveLength(1);
	});

	it('tries again on the next load() after a failure', async () => {
		const answers = [
			new Response(null, { status: 500 }),
			Response.json({ panels: { root: { elements: [] } } })
		];
		const fetch = vi.fn(async (input: RequestInfo | URL) => {
			const url = input instanceof Request ? input.url : String(input);
			return url.includes('/api/v3/external_sources')
				? Response.json({ external_sources: [source()] })
				: answers.shift()!;
		});
		const { requests } = await getExternalKnowledgePanelRequests(fetch, productContext);

		await expect(requests[0].load()).rejects.toThrow('500');
		await expect(requests[0].load()).resolves.toHaveProperty('knowledgePanels');
	});

	it('tells a failed source list from an empty one', async () => {
		await expect(getExternalSources(fakeFetch([]), 'en')).resolves.toEqual([]);

		const serverError = vi.fn(async () => new Response(null, { status: 500 }));
		await expect(getExternalSources(serverError, 'en')).rejects.toThrow('500');

		const offline = vi.fn(async () => Promise.reject(new TypeError('Failed to fetch')));
		await expect(getExternalSources(offline, 'en')).rejects.toThrow('Failed to fetch');
	});

	it('leaves the product page without sources when the list fails', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const serverError = vi.fn(async () => new Response(null, { status: 500 }));

		await expect(getExternalKnowledgePanelRequests(serverError, productContext)).resolves.toEqual({
			requests: []
		});
		expect(warn).toHaveBeenCalledOnce();
		warn.mockRestore();
	});
});
