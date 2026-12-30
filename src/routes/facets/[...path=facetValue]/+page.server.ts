import { error, redirect } from '@sveltejs/kit';
import { PUBLIC_QUERY_BASE_URL } from '$app/env/public';
import { FACETS_SORT_OPTIONS, getFacetPairs, type FacetSortOption } from '#lib/api/facets.js';
import { getCanonicalPairs } from '#lib/api/taxonomy/canonical.js';
import { facetPairsHref } from '#lib/ui/facets/facet-links.js';
import { parseUrlLocation } from '#lib/url-location.js';
import { queryFacetProducts } from '#lib/server/query-facet-products.js';
import { getQueryFilter, queryAllFacetValues } from '#lib/server/query-facets.js';
import { requireInt } from '#lib/utils.js';
import { MAP_FACETS } from '../map-facets';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params, url }) => {
	const page = requireInt(url.searchParams.get('page') || '1', () =>
		error(400, 'Invalid page number')
	);
	const pageSize = requireInt(url.searchParams.get('page_size') || '50', () =>
		error(400, 'Invalid page size')
	);
	if (page < 1 || pageSize < 1) error(400, 'Page and page size must be positive');

	const sortBy = url.searchParams.get('sort_by');
	if (sortBy && !FACETS_SORT_OPTIONS.includes(sortBy as FacetSortOption)) {
		error(400, 'Invalid sort option');
	}
	const searchOptions = { page, pageSize, sortBy: (sortBy as FacetSortOption) || undefined };

	// For example "brands/ferrero" or "brands/ferrero/categories/en:spreads"
	const facetPairs = getFacetPairs(params.path);
	if (facetPairs == null) error(404, 'Invalid facet path');

	// Query only knows tag ids, so unprefixed values like breakfast-cereals redirect once to en:breakfast-cereals
	const lang = parseUrlLocation(url.pathname)?.language ?? 'en';
	const canonicalPairs = await getCanonicalPairs(fetch, facetPairs, lang);
	if (canonicalPairs) {
		redirect(308, facetPairsHref(canonicalPairs, url.pathname, { query: url.search }));
	}

	// The first facet of the path, like "brands" in brands/ferrero
	const facet = facetPairs[0].facet;

	// Nested pages filter on every pair, so each facet needs a Query field
	const facetFilter = getQueryFilter(facetPairs);
	if (facetPairs.length > 1 && facetFilter == null) error(404, 'Unknown facet');

	const hasMap = Object.hasOwn(MAP_FACETS, facet);

	// Without a Query URL, or when Query fails, these stay null and the page falls back to Product Opener.
	const queryProductsPromise = (async () => {
		try {
			return await queryFacetProducts(fetch, PUBLIC_QUERY_BASE_URL, facetFilter, searchOptions);
		} catch (e) {
			console.error('Query failed for the facet value products, using Product Opener:', e);
			return null;
		}
	})();

	const mapValuesPromise = (async () => {
		if (!hasMap || !facetFilter) return null;
		try {
			return await queryAllFacetValues(fetch, PUBLIC_QUERY_BASE_URL, facet, facetFilter);
		} catch (e) {
			console.error('Query failed for the map values:', e);
			return null;
		}
	})();

	const [queryProducts, mapValues] = await Promise.all([queryProductsPromise, mapValuesPromise]);
	return { queryProducts, mapValues, searchOptions, facetPairs, facetFilter };
};
