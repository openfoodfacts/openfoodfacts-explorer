// OAuth callbacks must match the unprefixed URLs registered with Keycloak.
// eslint-disable-next-line no-restricted-imports
import { resolve } from '$app/paths';
import { dev } from '$app/env';
import {
	PUBLIC_OFF_BASE_URL,
	PUBLIC_ENVIRONMENT,
	PUBLIC_ROBOTOFF_URL,
	PUBLIC_IMAGES_URL,
	PUBLIC_NUTRIPATROL_URL,
	PUBLIC_AUTH_BASE_URL,
	PUBLIC_AUTH_PKCE_ID,
	PUBLIC_KEYCLOAK_REALM,
	PUBLIC_PRICES_API_URL
} from '$app/env/public';
import { toWebsiteFlavor, WEBSITE_FLAVOR_METADATA } from '#lib/flavor.js';

export {
	PUBLIC_ROBOTOFF_URL as ROBOTOFF_URL,
	PUBLIC_IMAGES_URL as IMAGE_HOST,
	PUBLIC_NUTRIPATROL_URL as NUTRIPATROL_URL
};

export const STATIC_HOST = 'https://static.openfoodfacts.org';
export const STATIC_PAGES_BASE_URL = 'https://world.openfoodfacts.org';
export const API_HOST = PUBLIC_OFF_BASE_URL || 'https://world.openfoodfacts.org';
export const IS_NON_PRODUCTION =
	dev || ['development', 'staging'].includes(PUBLIC_ENVIRONMENT ?? '');
export const SEARCH_URL = `${API_HOST}/api/v2/search`;
export const PRODUCT_EDIT_URL = `${API_HOST}/product/`;

export const TRACEABILITY_CODES_URL =
	'https://wiki.openfoodfacts.org/Food_Traceability_Codes/EU_Food_establishments';

export const USER_AGENT = `Open Food Facts Explorer (${import.meta.env.PACKAGE_VERSION})`;
export const COMMIT_SHA = import.meta.env.BUILD_COMMIT_SHA;

export const KP_ATTRIBUTE_IMG = (img: string) => `${STATIC_HOST}/images/attributes/dist/${img}`;
export const PRODUCT_URL = (barcode: string) => `${API_HOST}/api/v3/product/${barcode}.json`;

export const PRODUCT_WEBSITE_URL = (barcode: string, productType?: string) => {
	const flavor = toWebsiteFlavor(productType ?? '');
	return `${WEBSITE_FLAVOR_METADATA[flavor].apiBaseUrl}/product/${encodeURIComponent(barcode)}`;
};

export const PRODUCT_WEBSITE_NAME = (productType?: string) => {
	const flavor = toWebsiteFlavor(productType ?? '');
	return WEBSITE_FLAVOR_METADATA[flavor].displayName;
};
export const PRODUCT_IMAGE_URL = (path: string) => `${PUBLIC_IMAGES_URL}/images/products/${path}`;
export const PRODUCT_STATUS = {
	EMPTY: 'empty'
};

export const PRODUCT_TYPES = ['food', 'beauty', 'petfood', 'product'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

// TODO: Make this configurable via env vars
export const BACKEND_DOMAINS: Record<ProductType, string> = {
	food: 'openfoodfacts.org',
	beauty: 'openbeautyfacts.org',
	petfood: 'openpetfoodfacts.org',
	product: 'openproductsfacts.org'
};

export const OAUTH_IDP_BASE_URL = PUBLIC_AUTH_BASE_URL;
export const OAUTH_CLIENT_ID = PUBLIC_AUTH_PKCE_ID;
// Keycloak allowlists these fixed callback URLs without a location prefix.
export const OAUTH_REDIRECT_URI = (url: URL) => url.origin + resolve('/oauth/login/callback');
export const OAUTH_LOGOUT_REDIRECT_URI = (url: URL) =>
	url.origin + resolve('/oauth/logout/callback');
export const KEYCLOAK_REALM = PUBLIC_KEYCLOAK_REALM;
export const KEYCLOAK_URL = `${OAUTH_IDP_BASE_URL}/realms/${KEYCLOAK_REALM}`;
export const KEYCLOAK_ACCOUNT_URL = `${KEYCLOAK_URL}/account/#/`;

export const SORT_OPTIONS = [
	{ label: 'Most scanned products', value: '-unique_scans_n' },
	{ label: 'Products with the best Green-Score', value: 'environmental_score_grade' },
	{ label: 'Products with the best Nutri-Score', value: 'nutriscore_grade' },
	{ label: 'Recently added products', value: '-created_t' },
	{ label: 'Recently modified products', value: '-last_modified_t' }
];

export { PRO_PLATFORM_URL, getProPlatformUrl } from '#lib/url-location.js';

export const OPEN_PRICES_BASE_URL = PUBLIC_PRICES_API_URL || 'https://prices.openfoodfacts.org';
export const OPEN_PRICES_PRODUCT_URL = (barcode: string) =>
	`${OPEN_PRICES_BASE_URL}/product/${barcode}`;
export const OPEN_PRICES_PRODUCTS_URL = (barcode: string) =>
	`${OPEN_PRICES_BASE_URL}/products/${barcode}`;
export const OPEN_PRICES_ADD_PRICE_URL = (barcode: string) =>
	`${OPEN_PRICES_BASE_URL}/prices/add/multiple?${new URLSearchParams({ code: barcode })}`;

export const MATOMO_SITE_ID = 17;
export const MATOMO_HOST = 'https://analytics.openfoodfacts.org';

export const PRODUCT_REPORT_URL = (code: string, productType?: string) => {
	const flavor = toWebsiteFlavor(productType ?? '');
	const params = new URLSearchParams({
		barcode: code,
		source: 'web',
		flavor: WEBSITE_FLAVOR_METADATA[flavor].reportFlavor
	});
	return `${PUBLIC_NUTRIPATROL_URL}/flag/product/?${params.toString()}`;
};

export const IMAGE_REPORT_URL = (
	barcode: string,
	image_id: number,
	flavor: 'off' = 'off',
	source: 'web' = 'web'
) => {
	const params = new URLSearchParams({
		barcode,
		image_id: image_id.toString(),
		source,
		flavor
	});
	return `${PUBLIC_NUTRIPATROL_URL}/flag/image/?${params.toString()}`;
};
