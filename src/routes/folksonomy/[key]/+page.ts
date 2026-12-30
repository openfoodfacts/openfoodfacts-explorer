import { error } from '@sveltejs/kit';
import { createFolksonomyApi } from '#lib/api/folksonomy.js';
import { requireInt } from '#lib/utils.js';
import { getProductNames } from './product-names';
import type { PageLoad } from './$types';

export const ssr = false;

const PAGE_SIZE = 50;

export const load: PageLoad = async ({ fetch, params, url }) => {
	const { key } = params;

	const pageNumber = requireInt(url.searchParams.get('page') || '1', () =>
		error(400, 'Invalid page number')
	);
	if (pageNumber < 1) error(400, 'Invalid page number');

	const folksonomyApi = createFolksonomyApi(fetch);

	const { data: allTags, error: apiError } = (await folksonomyApi.getProducts(key)) ?? [];
	if (!allTags) throw new Error('Error loading folksonomy data: ' + apiError);

	const totalPages = Math.max(1, Math.ceil(allTags.length / PAGE_SIZE));
	const page = Math.min(pageNumber, totalPages);
	const tags = allTags.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

	let names: Record<string, string> = {};
	try {
		names = await getProductNames(
			fetch,
			tags.map((tag) => tag.product)
		);
	} catch (e) {
		console.error('Error loading the product names:', e);
	}

	return { tags, names, page, totalPages };
};
