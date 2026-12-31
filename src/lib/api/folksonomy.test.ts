import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = {
	PUBLIC_FOLKSONOMY_API_URL: ''
};

vi.mock('$app/env/public', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	return {
		...actual,
		get PUBLIC_FOLKSONOMY_API_URL() {
			return mockEnv.PUBLIC_FOLKSONOMY_API_URL;
		}
	};
});

const asFetch = (mock: unknown) => mock as typeof fetch;

describe('folksonomy API service', () => {
	beforeEach(() => {
		vi.resetModules();
		mockEnv.PUBLIC_FOLKSONOMY_API_URL = '';
	});

	describe('isConfigured safeguard', () => {
		it('returns false when PUBLIC_FOLKSONOMY_API_URL is empty', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = '';
			const { isConfigured } = await import('./folksonomy');

			expect(isConfigured()).toBe(false);
		});

		it('returns true when PUBLIC_FOLKSONOMY_API_URL is configured', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			const { isConfigured } = await import('./folksonomy');

			expect(isConfigured()).toBe(true);
		});
	});

	describe('getFolksonomyValues behavior & resilience', () => {
		it('queries configured baseUrl with the tag key and returns unwrapped values', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			const expectedValues = [{ k: 'packaging', v: 'glass', count: 12 }];

			const mockFetch = vi.fn().mockResolvedValue(
				new Response(JSON.stringify(expectedValues), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				})
			);

			const { getFolksonomyValues } = await import('./folksonomy');
			const values = await getFolksonomyValues(asFetch(mockFetch), 'packaging');

			expect(values).toEqual(expectedValues);

			// Verifies that the client actually targeted the configured baseUrl and resource key
			const calledUrl = mockFetch.mock.calls[0]?.[0];
			const urlString = calledUrl instanceof Request ? calledUrl.url : String(calledUrl);
			expect(urlString).toContain('https://api.folksonomy.openfoodfacts.org');
			expect(urlString).toContain('packaging');
		});

		it('gracefully returns an empty array when the API returns an error response', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

			// 404 response simulating missing key or error from folksonomy API
			const mockFetch = vi.fn().mockResolvedValue(
				new Response(JSON.stringify({ detail: 'Key not found' }), {
					status: 404,
					headers: { 'Content-Type': 'application/json' }
				})
			);

			const { getFolksonomyValues } = await import('./folksonomy');
			const values = await getFolksonomyValues(asFetch(mockFetch), 'non_existent_key');

			expect(values).toEqual([]);
			consoleSpy.mockRestore();
		});
	});

	describe('createFolksonomyApi auth token handling', () => {
		it('passes authToken from auth store so authenticated tag mutations succeed', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			vi.doMock('#lib/stores/auth.js', () => ({
				getAuthTokens: () => ({
					access_token: 'test-access-token',
					refresh_token: 'test-refresh-token',
					id_token: 'test-id-token'
				}),
				wrapFetchWithAuth: (fn: typeof fetch) => fn
			}));

			const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
			const { createFolksonomyApi } = await import('./folksonomy');
			const api = createFolksonomyApi(asFetch(mockFetch));

			const err = await api.removeTag({
				k: 'packaging',
				v: 'glass',
				product: '1234567890123',
				version: 1,
				owner: '',
				comment: null
			});

			expect(err).toBeUndefined();
			expect(mockFetch).toHaveBeenCalledTimes(1);
			const request = mockFetch.mock.calls[0]?.[0];
			expect(request).toBeInstanceOf(Request);
			expect((request as Request).headers.get('Authorization')).toBe('Bearer test-access-token');
		});

		it('rejects authenticated mutations when no auth token is available', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			vi.doMock('#lib/stores/auth.js', () => ({
				getAuthTokens: () => null,
				wrapFetchWithAuth: (fn: typeof fetch) => fn
			}));

			const mockFetch = vi.fn();
			const { createFolksonomyApi } = await import('./folksonomy');
			const api = createFolksonomyApi(asFetch(mockFetch));

			await expect(
				api.removeTag({
					k: 'packaging',
					v: 'glass',
					product: '1234567890123',
					version: 1,
					owner: '',
					comment: null
				})
			).rejects.toThrow('Auth token is required');
			expect(mockFetch).not.toHaveBeenCalled();
		});
	});
});
