import { error, isHttpError } from '@sveltejs/kit';
import type { FacetValueResponse } from '@openfoodfacts/openfoodfacts-nodejs';
import type { PageLoad } from './$types';
import {
	FacetHttpError,
	getFacetKnowledgePanels,
	getFacetValue,
	getTagKnowledgePanels
} from '#lib/api/facets.js';
import { getBulkProductAttributesAndImages } from '#lib/api/bulk-product-details.js';
import { getTaxo } from '#lib/api/taxonomy/api.js';
import { getOrDefault } from '#lib/api/taxonomy/types.js';
import { getLocale } from '#lib/i18n/index.js';
import { facetSeo } from '#lib/canonical/facet.js';
import { parseUrlLocation } from '#lib/url-location.js';
import { getFacetDistribution, queryValuesToDistribution } from './map-facets';
import { MAP_FACETS } from '../map-facets';

export const load: PageLoad = async ({ fetch, params, data, url }) => {
	const { facet, value } = params;
	const { searchOptions, queryProducts, mapValues } = data;
	const lang = parseUrlLocation(url.pathname)?.language ?? getLocale().split('-')[0].toLowerCase();
	const mapFacet = Object.hasOwn(MAP_FACETS, facet) ? MAP_FACETS[facet] : undefined;

	// Geographic taxonomy supplies localized names for the facet and map.
	const taxonomy = (async () => {
		if (!mapFacet) return undefined;
		try {
			return await getTaxo(facet, fetch);
		} catch (error) {
			console.error('Taxonomy fetch failed:', error);
			return undefined;
		}
	})();

	// Use Query products when configured, or fall back to Product Opener.
	const results = (async (): Promise<FacetValueResponse> => {
		try {
			const response = queryProducts ?? (await getFacetValue(fetch, facet, value, searchOptions));
			// Product Opener answers unknown facet values (e.g. /facets/nova-groups/4 instead
			// of en:4-ultra-processed-food-and-drink-products) with the facet's tag list,
			// `{ count, tags }`, instead of a product list.
			if (
				response &&
				typeof response === 'object' &&
				!('products' in response) &&
				'tags' in response &&
				Array.isArray((response as { tags: unknown }).tags)
			) {
				error(404, 'Facet value not found');
			}
			if (
				!response ||
				typeof response !== 'object' ||
				!('products' in response) ||
				!Array.isArray(response.products) ||
				typeof response.count !== 'number'
			) {
				throw new Error('Malformed facet value response received from upstream');
			}
			if (response.count === 0) {
				error(404, 'Facet value not found');
			}
			return response;
		} catch (err) {
			if (isHttpError(err)) throw err;
			if (err instanceof FacetHttpError && err.status === 404) {
				error(404, 'Facet value not found');
			}
			console.error('Product fetch failed:', err);
			error(500, 'An error occurred while fetching the facet data', {
				errors: [err instanceof Error ? err.message : 'Unknown error']
			});
		}
	})();

	// Knowledge panels are independent of the product list.
	const knowledgePanels = (async () => {
		try {
			return (await getFacetKnowledgePanels(fetch, facet, value)).knowledge_panels || {};
		} catch (error) {
			console.error('Knowledge panel fetch failed:', error);
			return {};
		}
	})();

	const tagKnowledgePanels = (async () => {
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
	return {
		searchOptions,
		facet: { name: facet, value: getOrDefault(taxo?.[value]?.name ?? {}, lang) ?? value },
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
		...facetSeo({ facet, value }, url, searchOptions.page)
	};
};
