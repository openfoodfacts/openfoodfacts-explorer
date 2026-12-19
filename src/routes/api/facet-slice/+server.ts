import { error, json } from '@sveltejs/kit';
import { PUBLIC_QUERY_BASE_URL } from '$app/env/public';
import { getFacetPairs } from '#lib/api/facets.js';
import { getQueryFilter, queryTopFacetValues } from '#lib/server/query-facets.js';
import { SLICE_FACETS } from '#lib/ui/facets/facet-links.js';
import { toFacetResults } from '../../facets/facet-results';
import type { RequestHandler } from './$types';

const VALUES_PER_FACET = 8;

/**
 * The top values of a few facets for the products of a facet page, for the "Slice by" menu.
 * Takes the page's pairs as `path`, e.g. ?path=brands/ferrero/labels/en:organic&lang=en
 */
export const GET: RequestHandler = async ({ fetch, url }) => {
	// getFacetPairs rejects odd paths, empty parts and repeated facets
	const path = url.searchParams.get('path') ?? '';
	const pairs = getFacetPairs(path);
	if (pairs == null) error(400, 'Invalid facet path');

	const filter = getQueryFilter(pairs);
	if (filter == null) error(404, 'Unknown facet');
	const lang = url.searchParams.get('lang') ?? 'en';

	// The slice facets that are not already in the path
	const facets: string[] = [];
	for (const facet of SLICE_FACETS) {
		const isInPath = pairs.some((pair) => pair.facet === facet);
		if (!isInPath) {
			facets.push(facet);
		}
	}

	// Every facet gets a group, even without values, so the menu still links to its full list
	const groups = await Promise.all(
		facets.map(async (facet) => {
			try {
				const values = await queryTopFacetValues(
					fetch,
					PUBLIC_QUERY_BASE_URL,
					facet,
					VALUES_PER_FACET,
					filter
				);
				// No Query URL, so no values to show
				if (values == null) {
					return { facet: facet, tags: [] };
				}
				const results = await toFacetResults(fetch, facet, { count: values.length, values }, lang);
				return { facet: facet, tags: results.tags };
			} catch (e) {
				console.error(`Slice values failed for ${facet}:`, e);
				return { facet: facet, tags: [] };
			}
		})
	);

	return json({ groups: groups });
};
