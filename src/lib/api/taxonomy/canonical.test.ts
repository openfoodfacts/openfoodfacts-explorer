import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { getCanonicalPairs, getCanonicalTagId } from './canonical';

const canonicalFetch = (body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body));

const answer = (tag: string, exists = true) => ({
	canonical_tags: [{ tag, exists_in_taxonomy: exists }],
	canonical_tags_list: tag,
	status: 'success'
});

const requestUrl = (fetch: ReturnType<typeof canonicalFetch>) => {
	const input = fetch.mock.calls[0][0];
	return new URL(input instanceof Request ? input.url : String(input));
};

describe('getCanonicalTagId', () => {
	it('returns the tag id of a known unprefixed value', async () => {
		const fetch = canonicalFetch(answer('en:breakfast-cereals'));

		expect(await getCanonicalTagId(fetch, 'categories', 'breakfast-cereals', 'en')).toBe(
			'en:breakfast-cereals'
		);
		const url = requestUrl(fetch);
		expect(url.pathname).toBe('/api/v3/taxonomy_canonicalize_tags');
		expect(url.searchParams.get('tagtype')).toBe('categories');
		expect(url.searchParams.get('local_tags_list')).toBe('breakfast-cereals');
		expect(url.searchParams.get('lc')).toBe('en');
	});

	it('asks with the taxonomy name of a hyphenated facet', async () => {
		const fetch = canonicalFetch(answer('en:4-ultra-processed-food-and-drink-products'));

		await getCanonicalTagId(fetch, 'nova-groups', '4', 'en');

		expect(requestUrl(fetch).searchParams.get('tagtype')).toBe('nova_groups');
	});

	it('does not ask for a value that already has a prefix or lists several values', async () => {
		const fetch = canonicalFetch(answer('en:breakfast-cereals'));

		expect(await getCanonicalTagId(fetch, 'categories', 'en:breakfast-cereals', 'en')).toBe(
			undefined
		);
		expect(await getCanonicalTagId(fetch, 'categories', 'a,b', 'en')).toBe(undefined);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('returns nothing for an unknown value or an unchanged value', async () => {
		expect(
			await getCanonicalTagId(canonicalFetch(answer('fr:zzqq', false)), 'categories', 'zzqq', 'fr')
		).toBe(undefined);
		expect(
			await getCanonicalTagId(canonicalFetch(answer('cereals')), 'categories', 'cereals', 'en')
		).toBe(undefined);
	});

	it('does not ask for brands or a facet the API cannot canonicalize', async () => {
		const fetch = canonicalFetch(answer('en:a'));

		expect(await getCanonicalTagId(fetch, 'brands', 'ferrero', 'en')).toBe(undefined);
		expect(await getCanonicalTagId(fetch, 'nutrition-grades', 'a', 'en')).toBe(undefined);
		expect(await getCanonicalTagId(fetch, 'editors', 'someone', 'en')).toBe(undefined);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('returns nothing when the request fails', async () => {
		const failure = { status: 'failure', errors: [{ message: { id: 'unrecognized_value' } }] };
		expect(await getCanonicalTagId(canonicalFetch(failure), 'categories', 'zzqq', 'en')).toBe(
			undefined
		);

		const offline = vi.fn(async () => {
			throw new TypeError('fetch failed');
		});
		expect(await getCanonicalTagId(offline, 'categories', 'breakfast-cereals', 'en')).toBe(
			undefined
		);
	});

	it('gives up without a redirect when the lookup is too slow', async () => {
		const timeout = new AbortController();
		const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
		onTestFinished(() => timeoutSpy.mockRestore());
		const hanging = vi.fn<typeof fetch>(
			(input) =>
				new Promise((_, reject) => {
					const { signal } = input as Request;
					signal.addEventListener('abort', () => reject(signal.reason));
				})
		);

		const lookup = getCanonicalTagId(hanging, 'categories', 'breakfast-cereals', 'en');
		await vi.waitFor(() => expect(hanging).toHaveBeenCalled());
		timeout.abort(new DOMException('timed out', 'TimeoutError'));

		expect(await lookup).toBe(undefined);
		expect(timeoutSpy.mock.calls[0][0]).toBeLessThanOrEqual(2000);
	});
});

describe('getCanonicalPairs', () => {
	it('replaces only the values that have a different tag id', async () => {
		const fetch = canonicalFetch(answer('en:breakfast-cereals'));
		const pairs = [
			{ facet: 'categories', value: 'breakfast-cereals' },
			{ facet: 'brands', value: 'kellogg-s' }
		];

		expect(await getCanonicalPairs(fetch, pairs, 'en')).toEqual([
			{ facet: 'categories', value: 'en:breakfast-cereals' },
			{ facet: 'brands', value: 'kellogg-s' }
		]);
	});

	it('returns undefined when every value is already a tag id', async () => {
		const fetch = canonicalFetch(answer('en:breakfast-cereals'));
		const pairs = [
			{ facet: 'categories', value: 'en:breakfast-cereals' },
			{ facet: 'labels', value: 'en:organic' }
		];

		expect(await getCanonicalPairs(fetch, pairs, 'en')).toBeUndefined();
		expect(fetch).not.toHaveBeenCalled();
	});
});
