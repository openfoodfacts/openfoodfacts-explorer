import { error, redirect } from '@sveltejs/kit';
import { PUBLIC_QUERY_BASE_URL } from '$app/env/public';
import { getFacetList } from '#lib/api/facets.js';
import { getCanonicalPairs } from '#lib/api/taxonomy/canonical.js';
import { facetPairsHref } from '#lib/ui/facets/facet-links.js';
import { parseUrlLocation } from '#lib/url-location.js';
import {
	getQueryFilter,
	isKnownFacet,
	queryAllFacetValues,
	queryFacetCounts
} from '#lib/server/query-facets.js';
import { requireInt } from '#lib/utils.js';
import type { PageServerLoad } from './$types';

import { MAP_FACETS } from '../map-facets';

export const load: PageServerLoad = async ({ fetch, params, url }) => {
	// For example "brands" or "brands/ferrero/categories"
	const list = getFacetList(params.path);
	if (list == null) {
		error(404, 'Invalid facet path');
	}

	// Redirect page numbers in the path (e.g. /facets/brands/nutella/2) to ?page=N before validating query params
	if (
		list.pairs.length > 0 &&
		/^[1-9]\d*$/.test(list.listFacet) &&
		Number.isSafeInteger(Number(list.listFacet))
	) {
		const search = new URLSearchParams(url.search);
		if (list.listFacet === '1') search.delete('page');
		else search.set('page', list.listFacet);
		redirect(
			308,
			facetPairsHref(list.pairs, url.pathname, { query: search.size ? `?${search}` : '' })
		);
	}

	const page = requireInt(url.searchParams.get('page') || '1', () =>
		error(400, 'Invalid page number')
	);
	const pageSize = requireInt(url.searchParams.get('page_size') || '50', () =>
		error(400, 'Invalid page size')
	);
	if (page < 1 || pageSize < 1) error(400, 'Page and page size must be positive');

	// Unprefixed values in a nested list like categories/breakfast-cereals/brands redirect once to their tag ids
	if (list.pairs.length > 0) {
		const lang = parseUrlLocation(url.pathname)?.language ?? 'en';
		const canonicalPairs = await getCanonicalPairs(fetch, list.pairs, lang);
		if (canonicalPairs) {
			const options = { listFacet: list.listFacet, query: url.search };
			redirect(308, facetPairsHref(canonicalPairs, url.pathname, options));
		}
	}

	// On a nested list like brands/ferrero/categories, every facet must be known to Query
	const isNested = list.pairs.length > 0;
	const filter = getQueryFilter(list.pairs);
	if (isNested) {
		if (filter == null || !isKnownFacet(list.listFacet)) {
			error(404, 'Unknown facet');
		}
	}

	// Without a Query URL, or when Query fails, this is null and the page loads the list from Product Opener
	let queryResults = null;
	try {
		queryResults = await queryFacetCounts(
			fetch,
			PUBLIC_QUERY_BASE_URL,
			list.listFacet,
			page,
			pageSize,
			filter ?? {}
		);
	} catch (e) {
		console.error('Query failed for the facet list, using Product Opener:', e);
	}

	// The map shows every value of a facet like countries, but only on the top facet list.
	// When Query fails, this stays null and the map uses the products on the page.
	let mapValues = null;
	if (!isNested && Object.hasOwn(MAP_FACETS, list.listFacet)) {
		try {
			mapValues = await queryAllFacetValues(fetch, PUBLIC_QUERY_BASE_URL, list.listFacet);
		} catch (e) {
			console.error('Query failed for the map values:', e);
		}
	}

	return { list, page, pageSize, queryResults, mapValues };
};
