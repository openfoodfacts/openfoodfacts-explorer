import { createProductsApi } from '#lib/api/product.js';
import {
	attributesToDefaultPreferences,
	type AttributeGroup,
	type AttributePreference
} from '#lib/stores/preferencesStore.js';

let cached: Promise<AttributePreference[]> | undefined;

/**
 * Loads the server's default attribute preferences, used for scoring until the user saves their own.
 * The result is cached for the page session; a failed request is retried on the next call.
 */
export function loadDefaultPreferences(fetch: typeof window.fetch): Promise<AttributePreference[]> {
	cached ??= (async () => {
		const { data, error } = await createProductsApi(fetch).getAttributeGroups();
		if (error || !data) throw new Error('Failed to load default attribute preferences');
		// FIXME: Remove cast when SDK fixes ids type being string | undefined
		return attributesToDefaultPreferences(data as AttributeGroup[]);
	})().catch((error) => {
		cached = undefined;
		throw error;
	});
	return cached;
}
