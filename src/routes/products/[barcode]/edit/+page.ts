import { error, redirect } from '@sveltejs/kit';
import { get } from 'svelte/store';

import {
	getTaxo,
	type Category,
	type Origin,
	type Label,
	type Brand,
	type Store,
	type Country,
	type Unit,
	type Allergen,
	createProductsApi,
	getNutritionInputSets,
	type ProductStateFailure
} from '#lib/api.js';
import { ERR_EDIT_FOOD_ONLY, type ProductStateResponse } from '#lib/api/errorUtils.js';
import { userInfo } from '#lib/stores/user.js';
import { PRODUCT_STATUS, type ProductType } from '#lib/const.js';

import type { PageLoad } from './$types';
import { dev } from '$app/env';
import { getLanguageCode, preferences } from '#lib/settings.js';
import { resolveForUrl } from '#lib/paths.js';
import { parseUrlLocation } from '#lib/url-location.js';

export const ssr = false;

export const load: PageLoad = async ({ fetch, params, url }) => {
	if (window == null) {
		error(500, 'This page requires a browser environment');
	}

	if (get(userInfo) == null && !dev) {
		redirect(
			302,
			resolveForUrl(url, 'loginrequired') +
				`?redirect=${encodeURIComponent(url.pathname + url.search)}`
		);
	}

	const off = createProductsApi(fetch);
	const location = parseUrlLocation(url.pathname);
	const logoutRedirect = `/products/${encodeURIComponent(params.barcode)}`;

	const productReq = await off.getProductV3(params.barcode, {
		lc: location?.language ?? getLanguageCode(get(preferences).locale),
		cc: location?.country ?? get(preferences).country
	});

	const { data: productState, error: productError } = productReq;
	const parsedError = (productError || null) as ProductStateResponse | null;
	// FIXME: Support editing products from the other Open Facts databases.
	if (parsedError?.result?.id === 'product_found_with_a_different_product_type') {
		error(403, ERR_EDIT_FOOD_ONLY);
	}
	const isNotFound =
		(parsedError && parsedError.result?.id === 'product_not_found') ||
		(productState &&
			productState.status === 'failure' &&
			productState.result?.id === 'product_not_found');

	if (!isNotFound && (productError || !productState)) {
		error(500, 'Error loading product');
	}

	if (
		productState &&
		productState.status === 'failure' &&
		productState.result?.id !== 'product_not_found'
	) {
		error(500, 'Failure to load product', {
			errors: (productState as ProductStateFailure).errors
		});
	}

	// TODO: switch to SDK
	const productType =
		productState && 'product' in productState
			? (productState.product.product_type as ProductType)
			: undefined;
	if (productType && productType !== 'food') {
		error(403, ERR_EDIT_FOOD_ONLY);
	}

	const inputSets = isNotFound ? [] : await getNutritionInputSets(fetch, params.barcode);

	const [categories, labels, brands, stores, origins, countries, units, allergens] =
		await Promise.all([
			getTaxo<Category>('categories', fetch, productType),
			getTaxo<Label>('labels', fetch, productType),
			getTaxo<Brand>('brands', fetch, productType),
			getTaxo<Store>('stores', fetch, productType),
			getTaxo<Origin>('origins', fetch, productType),
			getTaxo<Country>('countries', fetch, productType),
			getTaxo<Unit>('units', fetch, productType),
			getTaxo<Allergen>('allergens', fetch, productType)
		]);

	console.debug(`Product state for barcode ${params.barcode}:`, productState?.status || 'failure');

	if (isNotFound) {
		const stateErrors =
			productState && 'errors' in productState
				? (productState as ProductStateFailure).errors
				: undefined;

		return {
			logoutRedirect,
			state: {
				status: PRODUCT_STATUS.EMPTY,
				product: null,
				errors: stateErrors ?? parsedError?.errors ?? []
			},
			inputSets,
			categories,
			labels,
			brands,
			stores,
			origins,
			countries,
			units,
			allergens
		};
	}

	return {
		logoutRedirect,
		state: productState!,
		inputSets,
		categories,
		labels,
		brands,
		stores,
		origins,
		countries,
		units,
		allergens
	};
};
