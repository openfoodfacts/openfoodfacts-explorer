import type { FacetPair } from '../facets';
import { createProductsApi } from '../product';

type CanonicalTag = { tag: string; exists_in_taxonomy?: boolean };

// A slow taxonomy answer must not hold up the product list: past this, render without a redirect.
const LOOKUP_TIMEOUT_MS = 1500;

// Facets whose values taxonomy_canonicalize_tags turns into a language-prefixed tag id.
// Brands are left out: they come back as `xx:` ids, which are stored without the prefix too.
const CANONICAL_FACETS = new Set([
	'categories',
	'countries',
	'labels',
	'origins',
	'nova-groups',
	'packaging',
	'ingredients',
	'additives',
	'vitamins',
	'minerals',
	'amino-acids',
	'nucleotides',
	'other-nutritional-substances',
	'allergens',
	'traces',
	'misc',
	'languages',
	'states'
]);

/** The known taxonomy tag id of an unprefixed or localized facet value, when it differs from the value. */
export async function getCanonicalTagId(
	fetch: typeof window.fetch,
	facet: string,
	value: string,
	lang: string
): Promise<string | undefined> {
	if (!CANONICAL_FACETS.has(facet) || /[:,]/.test(value)) return undefined;
	try {
		const { data } = await createProductsApi(fetch).apiv3.client.GET(
			'/api/v3/taxonomy_canonicalize_tags',
			{
				params: {
					query: { tagtype: facet.replaceAll('-', '_'), local_tags_list: value, lc: lang }
				},
				signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS)
			}
		);
		const tag = (data as { canonical_tags?: CanonicalTag[] } | undefined)?.canonical_tags?.[0];
		if (!tag?.exists_in_taxonomy || tag.tag === value) return undefined;
		return tag.tag;
	} catch {
		return undefined;
	}
}

/**
 * The pairs of a facet path with every unprefixed value replaced by its tag id,
 * e.g. categories/breakfast-cereals/brands/ferrero -> categories/en:breakfast-cereals/brands/ferrero.
 * All values are looked up at the same time.
 *
 * @returns the new pairs, or undefined when no value changes
 */
export async function getCanonicalPairs(
	fetch: typeof window.fetch,
	pairs: FacetPair[],
	lang: string
): Promise<FacetPair[] | undefined> {
	const lookups = [];
	for (const pair of pairs) {
		lookups.push(getCanonicalTagId(fetch, pair.facet, pair.value, lang));
	}
	const tagIds = await Promise.all(lookups);

	let changed = false;
	const newPairs: FacetPair[] = [];
	for (let i = 0; i < pairs.length; i++) {
		const tagId = tagIds[i];
		if (tagId) {
			changed = true;
			newPairs.push({ facet: pairs[i].facet, value: tagId });
		} else {
			newPairs.push(pairs[i]);
		}
	}

	if (!changed) {
		return undefined;
	}
	return newPairs;
}
