import { type Country, type Language } from '@openfoodfacts/openfoodfacts-nodejs';

import { createProductsApi, getTaxo } from '#lib/api.js';
import { createPricesApi } from '#lib/api/prices.js';

import type { PageLoad } from './$types';

export const ssr = false;

export const load: PageLoad = async ({ fetch }) => {
	const off = createProductsApi(fetch);
	const pricesApi = createPricesApi(fetch);

	// Start loading currencies, but do not wait for them: the page can render without
	// the list, and the Open Prices schema it comes from is large.
	const currencies = pricesApi.getCurrenciesList().catch((error) => {
		console.error('Failed to load currencies', error);
		return [];
	});

	// These requests are independent, so run them in parallel.
	const [languages, countriesRaw, attributeGroupsResponse] = await Promise.all([
		getTaxo<Language>('languages', fetch),
		getTaxo<Country>('countries', fetch),
		// TODO: Replace with SDK call when available (API v3.4)
		off.apiv3.client.GET('/api/v3.4/attribute_groups')
	]);

	// Not every country has a language_code_2, so we need to filter them out
	// as they are used to store the language preference and to query the API
	// TODO: fix the taxonomy to add missing codes
	const countries = Object.fromEntries(
		Object.entries(countriesRaw).filter(([, country]) => country.country_code_2 != null)
	);

	const attributeGroups = attributeGroupsResponse.data?.attribute_groups ?? [];

	return {
		languages,
		countries,
		currencies,
		attributeGroups
	};
};
