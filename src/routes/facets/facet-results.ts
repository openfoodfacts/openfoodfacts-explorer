import type { FacetResponse, QueryFacetValue } from '@openfoodfacts/openfoodfacts-nodejs';
import { getTaxonomyNames } from '#lib/api/taxonomy/entries.js';
import { getOrDefault } from '#lib/api/taxonomy/types.js';

// TODO: Select taxonomy facets for the current product domain; this list is hardcoded for food.
const FACETS_WITH_TAXONOMY = new Set([
	'categories',
	'countries',
	'labels',
	'origins',
	'ingredients',
	'additives',
	'allergens',
	'languages',
	'packaging',
	'states'
]);

export type QueryResults = { count: number; values: QueryFacetValue[] };

/** The names of the values in some facet/value pairs, like "Italy" for en:italy. */
export async function getPairNames(
	fetch: typeof globalThis.fetch,
	pairs: { facet: string; value: string }[],
	lang: string
): Promise<string[]> {
	// Start every lookup first, so they load at the same time
	const downloads = [];
	for (const pair of pairs) {
		if (FACETS_WITH_TAXONOMY.has(pair.facet)) {
			downloads.push(
				getTaxonomyNames(fetch, pair.facet, [pair.value], lang).catch(() => undefined)
			);
		} else {
			downloads.push(undefined);
		}
	}
	const taxonomies = await Promise.all(downloads);

	const names: string[] = [];
	for (let i = 0; i < pairs.length; i++) {
		const pair = pairs[i];
		const taxonomy = taxonomies[i];

		const name = getOrDefault(taxonomy?.[pair.value]?.name ?? {}, lang);
		if (name) {
			names.push(name);
		} else {
			names.push(pair.value);
		}
	}
	return names;
}

/** Filter facet tags by a case-insensitive partial match against their localized name. */
export function filterFacetTags(results: FacetResponse, search: string): FacetResponse {
	const query = search.trim().toLocaleLowerCase();
	if (!query) return results;
	const tags = results.tags.filter((tag) => tag.name.toLocaleLowerCase().includes(query));
	return { count: tags.length, tags };
}

/** Slice a full facet response into a single page. */
export function paginateFacetResults(
	results: FacetResponse,
	page: number,
	pageSize: number
): FacetResponse {
	const start = (page - 1) * pageSize;
	return {
		count: results.count,
		tags: results.tags.slice(start, start + pageSize)
	};
}

/** Turn Query facet counts into the tag list Product Opener returns, with taxonomy names. */
export async function toFacetResults(
	fetch: typeof globalThis.fetch,
	facet: string,
	results: QueryResults,
	lang: string
): Promise<FacetResponse> {
	const taxonomy = FACETS_WITH_TAXONOMY.has(facet)
		? await getTaxonomyNames(
				fetch,
				facet,
				results.values.map(({ _id }) => _id),
				lang
			).catch(() => undefined)
		: undefined;

	// The API uses 1/0; -1 represents a taxonomy that could not be loaded.
	const known = (id: string) => {
		if (!taxonomy) return -1;
		return taxonomy[id] ? 1 : 0;
	};

	return {
		count: results.count,
		tags: results.values.map(({ _id, count }) => ({
			id: _id,
			known: known(_id),
			name:
				getOrDefault(taxonomy?.[_id]?.name ?? {}, lang) ??
				_id.replace(/^[a-z]{2}:/, '').replaceAll('-', ' '),
			products: count
		}))
	};
}
