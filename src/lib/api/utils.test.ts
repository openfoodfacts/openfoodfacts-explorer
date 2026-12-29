import { describe, it, expect, vi } from 'vitest';
import { wrapFetchWithCredentials } from './utils';

describe('wrapFetchWithCredentials', () => {
	it('removes credentials from URL', () => {
		const url = new URL('https://user:pass@example.com/api');
		const mockFetch = vi.fn();

		const { url: cleanedUrl } = wrapFetchWithCredentials(mockFetch as typeof fetch, url);

		expect(cleanedUrl.toString()).toBe('https://example.com/api');
	});

	it('does not modify fetch when no credentials are present', () => {
		const url = new URL('https://example.com/api');
		const mockFetch = vi.fn();

		const result = wrapFetchWithCredentials(mockFetch as typeof fetch, url);

		expect(result.fetch).toBe(mockFetch);
	});

	it('sends credentials with digits and symbols', async () => {
		const url = new URL('https://user1:p%40ss1@example.com/api');
		const mockFetch = vi.fn();

		const { fetch: wrappedFetch } = wrapFetchWithCredentials(mockFetch as typeof fetch, url);
		await wrappedFetch('https://example.com/api');

		const headers: Headers = mockFetch.mock.calls[0][1].headers;
		expect(headers.get('Authorization')).toBe('Basic ' + btoa('user1:p@ss1'));
	});

	it('rejects non-ASCII credentials', () => {
		const url = new URL('https://user:é@example.com/api');
		const mockFetch = vi.fn();

		expect(() => wrapFetchWithCredentials(mockFetch as typeof fetch, url)).toThrow(
			'Non-ASCII characters are not allowed in credentials'
		);
	});

	it('rejects a colon in the username', () => {
		const url = new URL('https://user%3Aname:pass@example.com/api');
		const mockFetch = vi.fn();

		expect(() => wrapFetchWithCredentials(mockFetch as typeof fetch, url)).toThrow(
			'Colons are not allowed in the username'
		);
	});

	it('allows a colon in the password', async () => {
		const url = new URL('https://user:pa%3Ass@example.com/api');
		const mockFetch = vi.fn();

		const { fetch: wrappedFetch } = wrapFetchWithCredentials(mockFetch as typeof fetch, url);
		await wrappedFetch('https://example.com/api');

		const headers: Headers = mockFetch.mock.calls[0][1].headers;
		expect(headers.get('Authorization')).toBe('Basic ' + btoa('user:pa:ss'));
	});
});
