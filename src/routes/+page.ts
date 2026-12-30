import { createProductsApi } from '#lib/api.js';
import { API_HOST } from '#lib/const.js';
import { fetchRequired } from '#lib/promises.js';
import { getWebsiteFlavorFromParam, WEBSITE_FLAVOR_METADATA } from '#lib/flavor.js';
import type { PageLoad } from './$types';

async function getNumberOfProducts(fetch: typeof window.fetch, apiHost: string): Promise<number> {
	const data = await fetchRequired(fetch, new URL('.json', apiHost));

	if (
		typeof data !== 'object' ||
		data === null ||
		!('count' in data) ||
		typeof data.count !== 'number'
	) {
		throw new Error('Invalid product count response');
	}

	return data.count;
}

async function getNumberOfContributors(
	fetch: typeof window.fetch,
	apiHost: string
): Promise<number> {
	if (apiHost === API_HOST) {
		const api = createProductsApi(fetch);
		const data = await api.getFacet('contributors');
		return data.count;
	}

	const data = await fetchRequired(fetch, new URL('/facets/contributors.json', apiHost));

	if (
		typeof data !== 'object' ||
		data === null ||
		!('count' in data) ||
		typeof data.count !== 'number'
	) {
		throw new Error('Invalid contributor count response');
	}

	return data.count;
}

export const load: PageLoad = async ({ fetch, url }) => {
	const flavor = getWebsiteFlavorFromParam(url.searchParams.get('flavor'));

	const apiHost =
		flavor === 'beauty' || flavor === 'petfood' || flavor === 'product'
			? WEBSITE_FLAVOR_METADATA[flavor].apiBaseUrl
			: API_HOST;

	const publicFetch: typeof window.fetch = (input, init) =>
		fetch(input, { ...init, credentials: 'omit' });

	const selectedFetch = apiHost === API_HOST ? fetch : publicFetch;

	const productCount = getNumberOfProducts(selectedFetch, apiHost);

	const contributorCount = getNumberOfContributors(selectedFetch, apiHost);

	return {
		productCount,
		contributorCount
	};
};
