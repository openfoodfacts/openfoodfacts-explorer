import { createSearchApi } from '#lib/api/search.js';

export const getProductNames = async (fetch: typeof window.fetch, codes: string[]) => {
	const names: Record<string, string> = {};
	if (codes.length === 0) {
		return names;
	}

	const quoted = codes.map((code) => `"${code}"`);
	const { data } = await createSearchApi(fetch).searchGet({
		q: `code:(${quoted.join(' OR ')})`,
		page_size: codes.length,
		fields: 'code,product_name'
	});
	if (!data || !('hits' in data)) {
		throw new Error('Search API unavailable');
	}

	for (const product of data.hits) {
		names[String(product.code)] = String(product.product_name ?? '');
	}
	return names;
};
