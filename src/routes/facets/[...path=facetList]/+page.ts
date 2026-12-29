import { error, isHttpError } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import {
	FacetHttpError,
	getFacet,
	getFacetForPairs,
	getFacetKnowledgePanels
} from '#lib/api/facets.js';
import { getLocale } from '#lib/i18n/index.js';
import type { FacetResponse, QueryFacetValue } from '@openfoodfacts/openfoodfacts-nodejs';
import { facetSeo } from '#lib/canonical/facet.js';
import type { Alternate } from '#lib/canonical/shared.js';
import { getPairNames, toFacetResults } from '../facet-results';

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
	const isNested = list.pairs.length > 0;

	try {
		// Query counts when it can, otherwise Product Opener
		let results: FacetResponse;
		if (data.queryResults) {
			results = await toFacetResults(fetch, list.listFacet, data.queryResults, getLocale());
		} else if (isNested) {
			results = await getFacetForPairs(fetch, list, { page, pageSize });
		} else {
			results = await getFacet(fetch, list.listFacet, { page, pageSize });
		}
		const pages = Math.ceil(results.count / pageSize);

		let mapResults = results;
		if (data.mapValues) {
			mapResults = toMapResults(data.mapValues);
		}

		// Knowledge panels and the canonical URL describe a whole facet, so nested lists have none
		let knowledgePanels = {};
		let canonicalUrl: string | undefined = undefined;
		let alternates: Alternate[] | undefined = undefined;
		if (!isNested) {
			try {
				const panelsResponse = await getFacetKnowledgePanels(fetch, list.listFacet);
				knowledgePanels = panelsResponse.knowledge_panels;
			} catch (e) {
				console.error('Facet knowledge panel fetch failed:', e);
			}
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
			pages,
			pageSize,
			page,
			knowledgePanels,
			canonicalUrl,
			alternates
		};
	} catch (e) {
		if (isHttpError(e)) throw e;
		if (e instanceof FacetHttpError && e.status === 404) {
			throw error(404, 'Facet not found');
		}
		throw error(500, 'An error occurred while fetching the facet data', {
			errors: [e instanceof Error ? e.message : 'Unknown error']
		});
	}
};
