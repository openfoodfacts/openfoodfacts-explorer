export const wrapFetch =
	(fetch: (url: string, options?: RequestInit) => Promise<Response>) =>
	(url: string, options?: RequestInit) =>
		fetch(url, { ...options });

/**
 * Maps a photo type to its corresponding OpenFoodFacts imagefield value
 * @param type - The photo type (e.g., 'Front', 'Ingredients', 'Nutrition', 'Packaging')
 * @param languageCode - The language code to append (e.g., 'en', 'fr')
 * @param photoTypes - Array of photo type definitions with id and label
 * @returns The formatted imagefield string for OpenFoodFacts API
 */
export function getImageFieldName(
	type: string,
	languageCode: string,
	photoTypes: Array<{ id: string; label: string }> = [
		{ id: 'front', label: 'Front' },
		{ id: 'ingredients', label: 'Ingredients' },
		{ id: 'nutrition', label: 'Nutrition' },
		{ id: 'packaging', label: 'Packaging' }
	]
): string {
	const typeId = photoTypes.find((pt) => pt.label === type)?.id || type.toLowerCase();

	switch (typeId) {
		case 'front':
			return `front_${languageCode}`;
		case 'ingredients':
			return `ingredients_${languageCode}`;
		case 'nutrition':
			return `nutrition_${languageCode}`;
		case 'packaging':
			return `packaging_${languageCode}`;
		default:
			return `${typeId}_${languageCode}`;
	}
}

/**
 * Deduplicate elements in an array based on a key function, preserving order
 *
 * The default policy is to keep the first occurrence of each unique key.
 * If you need to keep the last occurrence, you can reverse the array before
 * calling this function and then reverse the result.
 *
 * @param array - The array of elements to deduplicate
 * @param key - A function that returns a string key for each element
 */
export function deduplicate<T>(array: T[], key: (el: T) => string): T[] {
	const seen = new Set<string>();
	return array.filter((el) => {
		const value = key(el);
		if (seen.has(value)) return false;
		seen.add(value);
		return true;
	});
}

export function requireInt(value: string | null, error: () => never) {
	if (value === null || !/^[+-]?\d+$/.test(value.trim())) return error();
	const intValue = Number(value);
	if (!Number.isSafeInteger(intValue)) return error();
	return intValue;
}

/**
 * Validates and sanitizes a redirect URL to prevent Open Redirect vulnerabilities.
 * @param redirectUrl - The URL string to validate
 * @param origin - The application's current origin (e.g. url.origin)
 * @returns A safe relative path if valid, or '/' as a fallback
 */
export function getSafeRedirectUrl(redirectUrl: string | null | undefined, origin: string): string {
	if (!origin) {
		throw new Error(`getSafeRedirectUrl: invalid origin "${origin}"`);
	}

	let normalizedOrigin: string;
	try {
		normalizedOrigin = new URL(origin).origin;
	} catch {
		throw new Error(`getSafeRedirectUrl: invalid origin "${origin}"`);
	}

	if (!redirectUrl || !redirectUrl.startsWith('/') || redirectUrl.startsWith('//')) {
		return '/';
	}

	try {
		const targetUrl = new URL(redirectUrl, normalizedOrigin);
		if (targetUrl.origin !== normalizedOrigin) {
			return '/';
		}
		// Return only the relative portion to ensure safety
		return targetUrl.pathname + targetUrl.search + targetUrl.hash;
	} catch {
		return '/';
	}
}

/**
 * Where a login waits for the user to come back from Keycloak. Each login has its own entry, found
 * by its OAuth state, because several tabs can be logging in at the same time.
 * @param state - The OAuth state of the login
 * @returns The localStorage key
 */
export function pendingLoginKey(state: string): string {
	return `login:${state}`;
}

/**
 * @returns Whether the URL is an absolute http or https link, safe to use as a link target
 */
export function isHttpUrl(url: string | undefined): url is string {
	return url != null && /^https?:\/\//.test(url);
}
