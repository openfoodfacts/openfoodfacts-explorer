import { createProductsApi } from '#lib/api.js';
import { API_HOST } from '#lib/const.js';
import { getWebsiteFlavorFromParam, WEBSITE_FLAVOR_METADATA } from '#lib/flavor.js';
import { fetchRequired } from '#lib/promises.js';
import type { PageLoad } from './$types';

async function getNumberOfProducts(fetch: typeof window.fetch, host: string): Promise<number> {
	// The API doesn't provide a dedicated endpoint for getting the total number of products,
	// so we fetch the first page of products and read the "count" property from the response.

	const data = await fetchRequired(fetch, new URL('.json', host));
	if (
		typeof data !== 'object' ||
		data === null ||
		!('count' in data) ||
		typeof data.count !== 'number'
	) {
		throw new Error('Invalid response format: expected an object with a numeric "count" property');
	}
	return data.count;
}

async function getNumberOfContributors(fetch: typeof window.fetch, host: string): Promise<number> {
	const api = createProductsApi(fetch, host);
	const data = await api.getFacet('contributors');
	return data.count;
}

export const load: PageLoad = async ({ fetch, url }) => {
	const flavor = getWebsiteFlavorFromParam(url.searchParams.get('flavor'));
	const host = flavor && flavor !== 'food' ? WEBSITE_FLAVOR_METADATA[flavor].apiBaseUrl : API_HOST;
	const productCount = getNumberOfProducts(fetch, host);
	const contributorCount = getNumberOfContributors(fetch, host);
	return {
		productCount,
		contributorCount
	};
};
