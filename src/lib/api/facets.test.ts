import { describe, expect, it, vi, beforeEach } from 'vitest';
import { FacetHttpError, getFacet, getFacetValue, getTagKnowledgePanels } from './facets';
import { userAuthTokens } from '#lib/stores/auth.js';
import * as keycloakModule from '#lib/api.js';

describe('getTagKnowledgePanels', () => {
	const call = async (facet: string, value: string) => {
		const panels = { root: { elements: [] } };
		const fetch = vi.fn(async () => Response.json({ tag: { knowledge_panels: panels } }));
		const result = await getTagKnowledgePanels(fetch, facet, value, 'fr');
		const input = (fetch.mock.calls[0] as unknown[])[0];
		return { url: new URL(input instanceof Request ? input.url : String(input)), result, panels };
	};

	it('requests the tag panels with the server tag type and returns them', async () => {
		const { url, result, panels } = await call('nova-groups', 'unknown');
		expect(url.pathname).toBe('/api/v3/tag/nova_groups/unknown');
		expect(url.searchParams.get('lc')).toBe('fr');
		expect(url.searchParams.get('activate_knowledge_panel_nova_unknown')).toBe('1');
		expect(result).toEqual(panels);
	});

	it('maps packager codes to emb_codes', async () => {
		const { url } = await call('packager-codes', 'de-ni-33333-eg');
		expect(url.pathname).toBe('/api/v3/tag/emb_codes/de-ni-33333-eg');
	});

	it('returns no panels when the tag has none', async () => {
		const fetch = vi.fn(async () => Response.json({ tag: { tagid: 'en:4' } }));
		expect(await getTagKnowledgePanels(fetch, 'nova-groups', '4', 'en')).toEqual({});
	});
});

describe('facets API helpers', () => {
	beforeEach(() => {
		userAuthTokens.set(null);
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('throws FacetHttpError with status when getFacet receives a 404 response', async () => {
		const fetch = vi.fn(
			async () => new Response('Not Found', { status: 404, statusText: 'Not Found' })
		);

		await expect(getFacet(fetch, 'notafacet')).rejects.toMatchObject({
			name: 'FacetHttpError',
			status: 404
		});
	});

	it('throws FacetHttpError with status when getFacetValue receives a 404 response', async () => {
		const fetch = vi.fn(
			async () => new Response('Not Found', { status: 404, statusText: 'Not Found' })
		);

		await expect(
			getFacetValue(fetch, 'brands', 'zzqqxx-not-a-brand', { page: 1, pageSize: 50 })
		).rejects.toBeInstanceOf(FacetHttpError);
	});

	it('returns JSON when the response is OK', async () => {
		const payload = {
			count: 1,
			tags: [{ id: 'en:france', name: 'France', known: 1, products: 10 }]
		};
		const fetch = vi.fn(async () => Response.json(payload));

		await expect(getFacet(fetch, 'countries')).resolves.toEqual(payload);
	});

	it('allows wrapFetchWithAuth to refresh token and retry on 401 response', async () => {
		vi.stubGlobal('window', { location: { href: 'http://localhost/facets/countries' } });

		const base64url = (str: string) => Buffer.from(str).toString('base64url');
		const validExp = Math.floor(Date.now() / 1000) + 3600;
		const makeJwt = (id: string) =>
			`${base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${base64url(JSON.stringify({ exp: validExp, id }))}.sig`;

		const token1 = makeJwt('jwt-1');
		const token2 = makeJwt('jwt-2');

		userAuthTokens.set({
			access_token: token1,
			refresh_token: 'valid-refresh-token',
			expires_in: 3600,
			refresh_expires_in: 7200,
			token_type: 'Bearer'
		});

		const newTokens = {
			access_token: token2,
			refresh_token: 'new-refresh-token',
			expires_in: 3600,
			refresh_expires_in: 7200,
			token_type: 'Bearer'
		};

		vi.spyOn(keycloakModule, 'createKeycloakApi').mockReturnValue({
			refreshTokens: vi.fn().mockResolvedValue(newTokens)
		} as unknown as ReturnType<typeof keycloakModule.createKeycloakApi>);

		const payload = {
			count: 1,
			tags: [{ id: 'en:france', name: 'France', known: 1, products: 10 }]
		};

		let callCount = 0;
		const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			callCount++;
			const authHeader = (init?.headers as Headers)?.get?.('Authorization');
			if (callCount === 1) {
				expect(authHeader).toBe(`Bearer ${token1}`);
				return new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' });
			}
			expect(authHeader).toBe(`Bearer ${token2}`);
			return Response.json(payload);
		});

		const result = await getFacet(fetch, 'countries');
		expect(result).toEqual(payload);
		expect(callCount).toBe(2);
	});

	it('throws FacetHttpError(401) after an unsuccessful 401 retry', async () => {
		vi.stubGlobal('window', { location: { href: 'http://localhost/facets/countries' } });

		const base64url = (str: string) => Buffer.from(str).toString('base64url');
		const validExp = Math.floor(Date.now() / 1000) + 3600;
		const makeJwt = (id: string) =>
			`${base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${base64url(JSON.stringify({ exp: validExp, id }))}.sig`;

		userAuthTokens.set({
			access_token: makeJwt('jwt-1'),
			refresh_token: 'valid-refresh-token',
			expires_in: 3600,
			refresh_expires_in: 7200,
			token_type: 'Bearer'
		});

		const newTokens = {
			access_token: makeJwt('jwt-2'),
			refresh_token: 'new-refresh-token',
			expires_in: 3600,
			refresh_expires_in: 7200,
			token_type: 'Bearer'
		};

		vi.spyOn(keycloakModule, 'createKeycloakApi').mockReturnValue({
			refreshTokens: vi.fn().mockResolvedValue(newTokens)
		} as unknown as ReturnType<typeof keycloakModule.createKeycloakApi>);

		let callCount = 0;
		const fetch = vi.fn(async () => {
			callCount++;
			return new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' });
		});

		await expect(getFacet(fetch, 'countries')).rejects.toMatchObject({
			name: 'FacetHttpError',
			status: 401
		});
		expect(callCount).toBe(2);
	});
});
