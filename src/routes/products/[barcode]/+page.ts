import { error, redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

import { createProductsApi } from '#lib/api.js';

import { getLanguageCode } from '#lib/settings.js';
import { getLocale } from '#lib/i18n/index.js';
import { productSeo } from '#lib/canonical/product.js';
import { resolveForUrl } from '#lib/paths.js';
import { parseUrlLocation } from '#lib/url-location.js';
import {
	ERR_INVALID_BARCODE,
	ERR_PRODUCT_NOT_FOUND,
	type ProductStateResponse
} from '#lib/api/errorUtils.js';

function handleProductApiError(apiErrorWrapped: ProductStateResponse | null | undefined) {
	if (!apiErrorWrapped) return;

	const err = apiErrorWrapped as ProductStateResponse;
	const isInvalidFormat = err.errors?.some((e) => e.message?.id === 'invalid_code');
	// FIXME: This is a workaround until the SDK or API returns cleaner data.
	const cleanErrors = err.errors?.map((e) => ({
		...e,
		field: e.field ? { ...e.field, value: e.field.value ?? undefined } : undefined
	}));

	if (isInvalidFormat) {
		error(400, ERR_INVALID_BARCODE, { errors: cleanErrors });
	}

	if (err.result?.id === 'product_not_found') {
		error(404, ERR_PRODUCT_NOT_FOUND, { errors: cleanErrors });
	}

	error(500, 'Server Error', { errors: cleanErrors });
}

export const load: PageLoad = async ({ params, fetch, url }) => {
	const productsApi = createProductsApi(fetch);

	const lc = parseUrlLocation(url.pathname)?.language ?? getLanguageCode(getLocale());
	// `rev` is optional, but when present it must be a positive integer
	const revParam = url.searchParams.get('rev');
	if (revParam !== null && !/^[1-9]\d*$/.test(revParam)) {
		error(400, 'Invalid revision', { errors: [] });
	}
	const rev = revParam !== null ? Number(revParam) : undefined;

	const { data: state, error: apiErrorWrapped } = await productsApi.getProductV3(params.barcode, {
		product_type: 'all',
		fields: [
			'all',
			'knowledge_panels',
			`categories_tags_${lc}`,
			`brands_tags_${lc}`,
			`labels_tags_${lc}`,
			`origins_tags_${lc}`,
			`stores_tags_${lc}`,
			`countries_tags_${lc}`
		],
		// @ts-expect-error - This is a temporary workaround until the SDK supports these parameters.
		knowledge_panels_client: 'web',
		activate_knowledge_panel_product_information: 1,
		activate_knowledge_panels_ingredients_nutrition_first: 1,
		rev,
		lc
	});

	handleProductApiError(apiErrorWrapped);

	if (!state) {
		error(500, 'Unable to connect to Open Food Facts API', { errors: [] });
	}

	if (state.status === 'failure') {
		error(404, 'Failure to load product', { errors: state.errors });
	}

	// The API normalizes barcodes, for example 049000028904 to 0049000028904
	// (missing from the SDK type; product.code can differ on old revisions)
	const { code } = state as typeof state & { code?: string };
	if (code && code !== params.barcode) {
		redirect(308, resolveForUrl(url, '/products/[barcode]', { barcode: code }) + url.search);
	}

	const latestRev = rev
		? await productsApi
				.getProductV3(params.barcode, { product_type: 'all', fields: ['rev'] })
				.then(({ data }) => (data && data.status !== 'failure' ? data.product.rev : undefined))
				.catch(() => undefined)
		: undefined;

	const seo = state.product ? productSeo(state.product, url, params.barcode) : {};

	return { state, lc, rev, latestRev, ...seo };
};
