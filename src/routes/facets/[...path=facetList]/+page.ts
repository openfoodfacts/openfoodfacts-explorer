import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import { getFacet, getFacetForPairs, getFacetKnowledgePanels } from '#lib/api/facets.js';
import { getLocale } from '#lib/i18n/index.js';
import type { FacetResponse, QueryFacetValue } from '@openfoodfacts/openfoodfacts-nodejs';
import { facetSeo } from '#lib/canonical/facet.js';
import type { Alternate } from '#lib/canonical/shared.js';
import {
	filterFacetTags,
	getPairNames,
	paginateFacetResults,
	toFacetResults
} from '../facet-results';

function toMapResults(values: QueryFacetValue[]): FacetResponse {
	return {
		count: values.length,
		tags: values.map(({ _id, count }) => ({
			id: _id,
			name: _id,
			known: 1,
			products: count
		}))
	};
}

export const load: PageLoad = async ({ fetch, url, data }) => {
	const list = data.list;
	const page = data.page;
	const pageSize = data.pageSize;
	const countrySearch = data.countrySearch ?? '';
	const isNested = list.pairs.length > 0;

	try {
		let results: FacetResponse;
		let pages: number;
		let countrySearchIsPageLimited = false;

		if (!isNested && list.listFacet === 'countries' && countrySearch && data.mapValues) {
			// Filter across all country counts before paginating so matches on later pages are found
			const allResults = await toFacetResults(
				fetch,
				list.listFacet,
				{ count: data.mapValues.length, values: data.mapValues },
				getLocale()
			);
			const filtered = filterFacetTags(allResults, countrySearch);
			results = paginateFacetResults(filtered, page, pageSize);
			pages = Math.ceil(results.count / pageSize);
		} else {
			// Query counts when it can, otherwise Product Opener
			if (data.queryResults) {
				results = await toFacetResults(fetch, list.listFacet, data.queryResults, getLocale());
			} else if (isNested) {
				results = await getFacetForPairs(fetch, list, { page, pageSize });
			} else {
				results = await getFacet(fetch, list.listFacet, { page, pageSize });
			}
			pages = Math.ceil(results.count / pageSize);

			if (!isNested && list.listFacet === 'countries' && countrySearch) {
				// Without full Query values, we can only filter the current Product Opener page
				const filtered = filterFacetTags(results, countrySearch);
				results = { ...results, tags: filtered.tags };
				countrySearchIsPageLimited = true;
			}
		}

		let mapResults = results;
		if (data.mapValues) {
			mapResults = toMapResults(data.mapValues);
		}

		// Knowledge panels and the canonical URL describe a whole facet, so nested lists have none
		let knowledgePanels = {};
		let canonicalUrl: string | undefined = undefined;
		let alternates: Alternate[] | undefined = undefined;
		if (!isNested) {
			const panelsResponse = await getFacetKnowledgePanels(fetch, list.listFacet);
			knowledgePanels = panelsResponse.knowledge_panels;
			const seo = facetSeo({ facet: list.listFacet }, url, page);
			canonicalUrl = seo.canonicalUrl;
			alternates = seo.alternates;
		}

		let pairNames: string[] = [];
		if (isNested) {
			pairNames = await getPairNames(fetch, list.pairs, getLocale());
		}

		return {
			list,
			pairNames,
			results,
			mapResults,
			mapIsPageLimited: !data.mapValues,
			countrySearch,
			countrySearchIsPageLimited,
			pages,
			pageSize,
			page,
			knowledgePanels,
			canonicalUrl,
			alternates
		};
	} catch (e) {
		throw error(500, 'An error occurred while fetching the facet data', {
			errors: [e instanceof Error ? e.message : 'Unknown error']
		});
	}
};
