import { PUBLIC_QUERY_BASE_URL } from '$app/env/public';
import { createQueryProductApi } from '#lib/server/query-product-api.js';
import type { PageServerLoad } from './$types';
import { getWebsiteFlavorFromParam, WEBSITE_FLAVOR_METADATA } from '#lib/flavor.js';

import { REDUCED_FIELDS, type ProductReduced } from '#lib/api/product.js';

const categories = [
	'Snacks',
	'Beverages',
	'Dairies',
	'Breakfasts',
	'Meats',
	'Fruits',
	'Vegetables',
	'Cereals',
	'Sweets',
	'Sauces'
];

export const load: PageServerLoad = async ({ fetch, url }) => {
	const flavor = getWebsiteFlavorFromParam(url.searchParams.get('flavor')) ?? 'food';

	if (flavor !== 'food') {
		const baseUrl = WEBSITE_FLAVOR_METADATA[flavor].apiBaseUrl;

		const apiUrl = new URL('/api/v2/search', baseUrl);

		apiUrl.searchParams.set('page_size', '24');
		apiUrl.searchParams.set('fields', [...REDUCED_FIELDS, 'scans_n'].join(','));
		apiUrl.searchParams.set('sort_by', 'unique_scans_n');

		const labels = {
			beauty: 'Beauty products',
			petfood: 'Pet food products',
			product: 'Consumer products'
		};

		try {
			const response = await fetch(apiUrl.toString(), {
				credentials: 'omit',
				signal: AbortSignal.timeout(10000)
			});

			if (!response.ok) {
				throw new Error('Catalog API request failed');
			}

			const result = await response.json();

			const products = (
				(result.products ?? []) as (ProductReduced & {
					scans_n?: number;
				})[]
			).filter((product) => typeof product.code === 'string');

			const productCardsByCode = Object.fromEntries(
				products.map((product) => [product.code, product])
			);

			return {
				querySections: null,
				catalogExplore: {
					sections: products.length
						? [
								{
									category: labels[flavor],
									products
								}
							]
						: [],
					productCardsByCode
				}
			};
		} catch (error) {
			console.error('Catalog product request failed', error);

			return {
				querySections: null,
				catalogExplore: {
					sections: [],
					productCardsByCode: {}
				}
			};
		}
	}
	if (!PUBLIC_QUERY_BASE_URL) return { querySections: null };

	const api = createQueryProductApi(fetch, PUBLIC_QUERY_BASE_URL);

	const fetchCategoryProducts = async (category: string) => {
		try {
			const { data, response } = await api.POST('/find', {
				signal: AbortSignal.timeout(5000),
				body: {
					filter: { categories_tags: `en:${category.toLowerCase()}` },
					projection: { code: true, scans_n: true },
					sort: [['popularity_key', -1]],
					limit: 6,
					skip: 0
				}
			});
			if (!response.ok || !Array.isArray(data)) throw new Error('Invalid Query response');
			const products = data.filter(
				(product): product is { code: string; scans_n?: number } =>
					typeof product.code === 'string' && product.code.length > 0
			);
			return {
				category,
				products: products.map(({ code, scans_n }) => ({
					code,
					...(typeof scans_n === 'number' ? { scans_n } : {})
				}))
			};
		} catch (error) {
			console.error('Explore Query request failed', { category, error });
			return null;
		}
	};

	const querySections = await Promise.all(categories.map(fetchCategoryProducts));
	return { querySections };
};
