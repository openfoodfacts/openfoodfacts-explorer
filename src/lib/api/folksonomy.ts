import { Folksonomy } from '@openfoodfacts/openfoodfacts-nodejs';
import { getAuthTokens, wrapFetchWithAuth } from '#lib/stores/auth.js';
import { PUBLIC_FOLKSONOMY_API_URL } from '$app/env/public';

const BASE_URL = PUBLIC_FOLKSONOMY_API_URL || undefined;

export function isConfigured() {
	return BASE_URL != null;
}

export function createFolksonomyApi(fetch: typeof window.fetch): Folksonomy {
	const wrappedFetch = wrapFetchWithAuth(fetch);
	// The SDK refuses to save tags without a token
	const authToken = getAuthTokens()?.access_token;
	return new Folksonomy(wrappedFetch, { baseUrl: BASE_URL, authToken });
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
