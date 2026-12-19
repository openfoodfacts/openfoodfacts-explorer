import { Folksonomy } from '@openfoodfacts/openfoodfacts-nodejs';
import { wrapFetchWithAuth } from '#lib/stores/auth.js';
import { PUBLIC_FOLKSONOMY_API_URL } from '$app/env/public';

const BASE_URL = PUBLIC_FOLKSONOMY_API_URL || undefined;

export function isConfigured() {
	return BASE_URL != null;
}

export function createFolksonomyApi(fetch: typeof window.fetch): Folksonomy {
	const wrappedFetch = wrapFetchWithAuth(fetch);
	return new Folksonomy(wrappedFetch, { baseUrl: BASE_URL });
}

export async function getFolksonomyValues(fetch: typeof window.fetch, key: string) {
	const folksonomyApi = createFolksonomyApi(fetch);
	const response = await folksonomyApi.getValues(key);
	if ('error' in response) {
		console.error(response.error);
		return [];
	}
	return response.data;
}

/** Property keys known to Folksonomy Engine, for autocomplete. Empty when the request fails. */
export async function getFolksonomyKeys(fetch: typeof window.fetch): Promise<string[]> {
	const folksonomyApi = createFolksonomyApi(fetch);
	const { data } = await folksonomyApi.getKeys();
	return (data ?? []).map((key) => key.k);
}

/**
 * Add a property (key = value) to a product in Folksonomy Engine.
 *
 * This only creates a property: when the product already has a value for this key,
 * Folksonomy Engine refuses the request and the existing value is kept.
 * The request goes through the SDK client with the user's OAuth token, added by `wrapFetchWithAuth`.
 * (`Folksonomy.addTag` would refuse to run, as it expects a token passed to its constructor.)
 * @returns An object with `error` set when the property was not added
 */
export async function addFolksonomyProperty(
	fetch: typeof window.fetch,
	code: string,
	key: string,
	value: string,
	comment: string
): Promise<{ error?: string }> {
	if (key.trim() === '' || value.trim() === '') {
		return { error: 'The property key and value are required' };
	}

	const folksonomyApi = createFolksonomyApi(fetch);
	const { error, response } = await folksonomyApi.client.POST('/product', {
		// An empty owner makes the property public, as on the product page.
		body: { product: code, k: key.trim(), v: value.trim(), owner: '', version: 1, comment }
	});

	if (error || !response.ok) {
		return { error: `Failed to add the property: ${JSON.stringify(error ?? response.status)}` };
	}
	return {};
}
