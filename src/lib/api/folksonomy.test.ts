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

	describe('getFolksonomyKeys', () => {
		it('returns the key names', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			const mockFetch = vi
				.fn()
				.mockResolvedValue(Response.json([{ k: 'vegan', count: 3, values: 2 }, { k: 'color' }]));

			const { getFolksonomyKeys } = await import('./folksonomy');

			expect(await getFolksonomyKeys(asFetch(mockFetch))).toEqual(['vegan', 'color']);
		});

		it('returns no key when the request fails', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			const mockFetch = vi.fn().mockResolvedValue(Response.json({}, { status: 500 }));

			const { getFolksonomyKeys } = await import('./folksonomy');

			expect(await getFolksonomyKeys(asFetch(mockFetch))).toEqual([]);
		});
	});

	describe('addFolksonomyProperty', () => {
		const requestOf = (mockFetch: ReturnType<typeof vi.fn>) => {
			const [input, init] = mockFetch.mock.calls[0] as [RequestInfo | URL, RequestInit | undefined];
			return input instanceof Request ? input : new Request(String(input), init);
		};

		it('creates a public property with version 1', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			const mockFetch = vi.fn().mockResolvedValue(Response.json('ok'));

			const { addFolksonomyProperty } = await import('./folksonomy');
			const result = await addFolksonomyProperty(
				asFetch(mockFetch),
				'3017620422003',
				' vegan ',
				'yes ',
				'[Explorer bulk] test'
			);

			expect(result).toEqual({});
			const request = requestOf(mockFetch);
			expect(request.method).toBe('POST');
			expect(request.url).toBe('https://api.folksonomy.openfoodfacts.org/product');
			expect(await request.json()).toEqual({
				product: '3017620422003',
				k: 'vegan',
				v: 'yes',
				owner: '',
				version: 1,
				comment: '[Explorer bulk] test'
			});
		});

		it('reports a refused request, e.g. when the product already has this key', async () => {
			mockEnv.PUBLIC_FOLKSONOMY_API_URL = 'https://api.folksonomy.openfoodfacts.org';
			const mockFetch = vi
				.fn()
				.mockResolvedValue(Response.json({ detail: 'Key exists' }, { status: 422 }));

			const { addFolksonomyProperty } = await import('./folksonomy');
			const result = await addFolksonomyProperty(asFetch(mockFetch), '1', 'vegan', 'yes', 'c');

			expect(result.error).toContain('Key exists');
		});

		it('sends nothing without a key or a value', async () => {
			const mockFetch = vi.fn();

			const { addFolksonomyProperty } = await import('./folksonomy');

			expect(
				(await addFolksonomyProperty(asFetch(mockFetch), '1', 'vegan', ' ', 'c')).error
			).toBeDefined();
			expect(
				(await addFolksonomyProperty(asFetch(mockFetch), '1', '', 'yes', 'c')).error
			).toBeDefined();
			expect(mockFetch).not.toHaveBeenCalled();
		});
	});
});
