import { error as svelteError, isHttpError } from '@sveltejs/kit';
import type { FacetValueResponse } from '@openfoodfacts/openfoodfacts-nodejs';
import type { PageLoad } from './$types';
import {
	FacetHttpError,
	getFacetKnowledgePanels,
	getFacetValue,
	getProductsForFacetFilter,
	getTagKnowledgePanels
} from '#lib/api/facets.js';
import { getBulkProductAttributesAndImages } from '#lib/api/bulk-product-details.js';
import { getTaxonomyNames } from '#lib/api/taxonomy/entries.js';
import { getOrDefault } from '#lib/api/taxonomy/types.js';
import { getLocale } from '#lib/i18n/index.js';
import { facetSeo } from '#lib/canonical/facet.js';
import { parseUrlLocation } from '#lib/url-location.js';
import { getFacetDistribution, queryValuesToDistribution } from '../facet-distribution';
import { MAP_FACETS } from '../map-facets';
import { getPairNames } from '../facet-results';

export const load: PageLoad = async ({ fetch, data, url }) => {
	const { searchOptions, queryProducts, mapValues, facetPairs, facetFilter } = data;
	// The first facet and value of the path, like brands and ferrero in brands/ferrero
	const facet = facetPairs[0].facet;
	const value = facetPairs[0].value;
	const isNested = facetPairs.length > 1;
	const lang = parseUrlLocation(url.pathname)?.language ?? getLocale().split('-')[0].toLowerCase();
	const mapFacet = Object.hasOwn(MAP_FACETS, facet) ? MAP_FACETS[facet] : undefined;

	// Use Query products when configured, or fall back to Product Opener.
	const results = (async (): Promise<FacetValueResponse> => {
		try {
			let response: FacetValueResponse;
			if (queryProducts) {
				response = queryProducts;
			} else if (isNested && facetFilter) {
				// The search API returns the same count, page and products fields
				response = (await getProductsForFacetFilter(
					fetch,
					facetFilter,
					searchOptions
				)) as FacetValueResponse;
			} else {
				response = await getFacetValue(fetch, facet, value, searchOptions);
			}
			// Product Opener answers some values it doesn't know (e.g. /facets/nova-groups/4)
			// with the facet's tag list, `{ count, tags }`, instead of a product list.
			if (!Array.isArray(response.products) || response.count === 0) {
				throw svelteError(404, 'Facet value not found');
			}
			return response;
		} catch (e) {
			if (isHttpError(e)) throw e;
			if (e instanceof FacetHttpError && e.status === 404) {
				throw svelteError(404, 'Facet value not found');
			}
			console.error('Product fetch failed:', e);
			throw svelteError(500, 'An error occurred while fetching facet value data');
		}
	})();

	// Localized names for the facet value and the map. Only the tags the page shows are looked up.
	const taxonomy = (async () => {
		if (!mapFacet) return undefined;
		let mapTags: string[];
		if (mapValues) {
			mapTags = mapValues.map(({ _id }) => _id);
		} else {
			const { products } = await results;
			mapTags = products.flatMap(
				(product) => (product as Record<string, unknown>)[mapFacet.tagsField] ?? []
			) as string[];
		}
		try {
			return await getTaxonomyNames(fetch, facet, [value, ...mapTags], lang);
		} catch (error) {
			console.error('Taxonomy fetch failed:', error);
			return undefined;
		}
	})();

	// Knowledge panels are independent of the product list.
	// They describe one facet value, so nested pages do not show them.
	const knowledgePanels = (async () => {
		if (isNested) return {};
		try {
			return (await getFacetKnowledgePanels(fetch, facet, value)).knowledge_panels || {};
		} catch (error) {
			console.error('Knowledge panel fetch failed:', error);
			return {};
		}
	})();

	const tagKnowledgePanels = (async () => {
		if (isNested) return {};
		try {
			return await getTagKnowledgePanels(fetch, facet, value, lang);
		} catch (error) {
			console.error('Tag knowledge panel fetch failed:', error);
			return {};
		}
	})();

	// Fetch scoring attributes and card images together for the product codes.
	const productDetails = (async () => {
		const { products } = await results;
		if (products.length === 0) return { attributesByCode: {}, imagesByCode: {} };
		try {
			return await getBulkProductAttributesAndImages(
				fetch,
				products.map((product) => product.code)
			);
		} catch (error) {
			console.error('Product attribute fetch failed:', error);
			return { attributesByCode: {}, imagesByCode: {} };
		}
	})();

	// Query provides full-result map counts; the fallback uses current-page products.
	const distributionData = (async () => {
		const taxo = await taxonomy;
		if (mapValues) return queryValuesToDistribution(mapValues, taxo, lang);
		if (!mapFacet) return null;
		return getFacetDistribution((await results).products, mapFacet.tagsField, taxo, lang);
	})();

	const [taxo, products, panels, tagPanels, details, distribution] = await Promise.all([
		taxonomy,
		results,
		knowledgePanels,
		tagKnowledgePanels,
		productDetails,
		distributionData
	]);

	let pairNames: string[] = [];
	if (isNested) {
		pairNames = await getPairNames(fetch, facetPairs, lang);
	}

	return {
		searchOptions,
		pairNames,
		facet: { name: facet, value: getOrDefault(taxo?.[value]?.name ?? {}, lang) ?? value },
		facetPairs,
		// The drilldown pages need a Query field for every facet in the path
		canExploreBy: facetFilter != null,
		results: {
			...products,
			products: products.products.map((product) => {
				const image = details.imagesByCode[product.code];
				return image ? Object.assign({}, product, { image_front_small_url: image }) : product;
			})
		},
		knowledgePanels: panels,
		tagKnowledgePanels: tagPanels,
		productAttributes: details.attributesByCode,
		distributionData: distribution,
		mapIsPageLimited: !mapValues,
		mapFacet: mapFacet ?? null,
		// The canonical only knows single facet pages, so nested pages leave it out
		...(isNested ? {} : facetSeo({ facet, value }, url, searchOptions.page))
	};
};
