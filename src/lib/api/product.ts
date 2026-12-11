import { API_HOST, PRODUCT_IMAGE_URL } from '#lib/const.js';
import { get } from 'svelte/store';
import type { KnowledgePanels } from './knowledgepanels';
import type { Nutriments } from './nutriments';
import { getLanguageCode, preferences } from '#lib/settings.js';
import {
	type PackagingComponent,
	type PackagingTaxonomyTag,
	type ProductV3,
	OpenFoodFacts
} from '@openfoodfacts/openfoodfacts-nodejs';
import { wrapFetchWithAuth } from '#lib/stores/auth.js';
import type { BulkTagField } from '#lib/bulkActions.js';

export type { PackagingTaxonomyTag, PackagingComponent };

export function createProductsApi(fetch: typeof window.fetch) {
	const fetchToUse = wrapFetchWithAuth(fetch);
	return new OpenFoodFacts(fetchToUse, { host: API_HOST });
}

/**
 * Fetch the Contribution card with the product history table in it.
 * The server only builds the history for a logged-in user, so this runs in the browser after login.
 * @returns The panels, or an empty object when there is no history or the request fails
 */
export async function getProductHistoryPanels(
	fetch: typeof window.fetch,
	code: string,
	lc: string
): Promise<KnowledgePanels> {
	try {
		const { data } = await createProductsApi(fetch).getProductV3(code, {
			product_type: 'all',
			fields: ['knowledge_panels'],
			knowledge_panels_included: 'contribution_card',
			// @ts-expect-error - This is a temporary workaround until the SDK supports these parameters.
			activate_knowledge_panel_product_history: 1,
			knowledge_panels_client: 'web',
			lc
		});
		const panels = (data?.status === 'success' ? data.product.knowledge_panels : undefined) as
			KnowledgePanels | undefined;
		return panels?.product_history ? panels : {};
	} catch {
		return {};
	}
}

/**
 * Add the history panels to the product's panels, so the Contribution card shows the history table.
 * @param panels - The product's panels from the page load
 * @param history - The result of `getProductHistoryPanels` for the same product
 * @returns The product's panels, with the Contribution card that has the history added or swapped in
 */
export function addHistoryPanel(
	panels: KnowledgePanels,
	history: KnowledgePanels
): KnowledgePanels {
	const historyRoot = history.root?.elements;
	if (!historyRoot) return panels;

	const panelId = (e: unknown) =>
		(e as { panel_element?: { panel_id?: string } }).panel_element?.panel_id;
	const elements = [...(panels.root?.elements ?? [])] as typeof historyRoot;

	// A page load without the login token (anonymous, or the first server-side render) has no
	// Contribution card in root, so add it above the product card like the server orders it.
	// A logged-in page load already has it, and must not get a second one.
	const present = new Set(elements.map(panelId));
	const missing = historyRoot.filter((e) => !present.has(panelId(e)));
	const productCard = elements.findIndex((e) => panelId(e) === 'product_card');
	elements.splice(productCard < 0 ? elements.length : productCard, 0, ...missing);

	return { ...panels, ...history, root: { ...panels.root, elements } };
}

export async function getBulkProductAttributes(
	fetch: typeof window.fetch,
	productCodes: string[]
): Promise<Record<string, ProductAttributeForScoringGroup[]>> {
	if (productCodes.length === 0) {
		return {};
	}

	const off = createProductsApi(fetch);

	const params = new URLSearchParams({
		code: productCodes.join(','),
		page_size: String(productCodes.length),
		fields: 'product_name,code,attribute_groups'
	});

	const { data, error } = await off.apiv2.search(Object.fromEntries(params.entries()));

	if (!data) {
		throw new Error(`No data returned for bulk product attributes: ${error || 'unknown error'}`);
	}

	// Create a map of product code to attribute groups
	const attributesByCode: Record<string, ProductAttributeForScoringGroup[]> = {};
	for (const product of data.products || []) {
		// @ts-expect-error - FIXME: deduplicate attribute groups definition
		attributesByCode[product.code!] = product.attribute_groups || [];
	}

	return attributesByCode;
}

export async function addOrEditProductV2(
	fetch: typeof window.fetch,
	product: Product & { comment?: string }
) {
	const off = createProductsApi(fetch);
	// @ts-expect-error - we should use v3
	return off.addOrEditProductV2(product);
}

/**
 * Update the barcode of a product (moderator-only action).
 * This sends a POST request to the OFF API with the current code and the new code.
 * @param fetch - The fetch function
 * @param currentCode - The current barcode of the product
 * @param newCode - The correct barcode to replace the current one
 * @returns An object with `data` on success or `error` with a message on failure
 */
export async function updateBarcode(
	fetch: typeof window.fetch,
	currentCode: string,
	newCode: string
): Promise<{ data?: unknown; error?: string }> {
	const off = createProductsApi(fetch);

	try {
		const success = await off.apiv2.changeBarcode(currentCode, newCode);
		return { data: success };
	} catch (error) {
		console.error('Error updating barcode:', error);
		return { error: error instanceof Error ? error.message : String(error) };
	}
}

/**
 * Move images from one product to another (moderator-only action).
 * @param fetch - The fetch function
 * @param code - source product barcode
 * @param imgids - comma-separated list of image IDs (e.g. "1,2,3")
 * @param moveToBarcode - destination product barcode
 * @param copyData - whether to copy product data to destination
 */
export async function moveImages(
	fetch: typeof window.fetch,
	code: string,
	imgids: string,
	moveToBarcode: string,
	copyData: boolean = false
): Promise<{ data?: boolean; error?: string }> {
	try {
		const result = await createProductsApi(fetch).moveImages(code, imgids, moveToBarcode, copyData);
		if ('error' in result) {
			return { error: result.error.message };
		}
		return { data: true };
	} catch (error) {
		console.error('Error moving images:', error);
		return { error: error instanceof Error ? error.message : String(error) };
	}
}

/**
 * Delete product images by moving them to trash (moderator-only action).
 * @param fetch - The fetch function
 * @param code - product barcode
 * @param imgids - comma-separated list of image IDs (e.g. "1,2,3")
 */
export async function deleteImages(
	fetch: typeof window.fetch,
	code: string,
	imgids: string
): Promise<{ data?: boolean; error?: string }> {
	try {
		const result = await createProductsApi(fetch).deleteImages(code, imgids);
		if ('error' in result) {
			return { error: result.error.message };
		}
		return { data: true };
	} catch (error) {
		console.error('Error deleting images:', error);
		return { error: error instanceof Error ? error.message : String(error) };
	}
}

/**
 * Delete a product page (moderator-only action).
 * This sends a POST request to /cgi/product.pl with the required parameters.
 * @param fetch - The fetch function
 * @param code - The barcode of the product to delete
 * @param comment - The reason/comment for deletion
 * @returns An object with `data` on success or `error` with a message on failure
 */
export async function deleteProduct(
	fetch: typeof window.fetch,
	code: string,
	comment: string
): Promise<{ data?: boolean; error?: string }> {
	try {
		return { data: await createProductsApi(fetch).deleteProduct(code, comment) };
	} catch (error) {
		console.error('Error deleting product:', error);
		return {
			error: error instanceof Error ? error.message : String(error)
		};
	}
}

/**
 * Fetch taxonomy suggestions for packaging fields (shapes, materials, labels, recycling, etc.)
 * @param fetch - The fetch function
 * @param tagtype - The taxonomy type (e.g. 'packaging_shapes', 'labels')
 * @param searchString - Optional search string for autocomplete filtering
 * @param limit - Maximum number of suggestions (default 25, max 400)
 * @returns Array of suggestion strings
 */
export async function getTaxonomySuggestions(
	fetch: typeof window.fetch,
	tagtype: string,
	searchString?: string,
	limit: number = 25
) {
	const off = createProductsApi(fetch);
	const lc = getLanguageCode(get(preferences).locale);
	const cc = get(preferences).country;

	return off.apiv3.getTaxonomySuggestions({
		tagtype,
		lc,
		...(cc && { cc }),
		...(searchString && { string: searchString }),
		limit: String(limit)
	});
}

/**
 * Cleans a packaging component object before sending it to the API.
 * This extracts localized strings from taxonomy fields and removes null/empty values.
 * @param component The raw packaging component
 * @returns A clean object ready for the V3 API
 */
export function cleanPackagingComponent(
	component: PackagingComponent
): Record<string, string | number> {
	const cleaned: Record<string, string | number> = {};

	if (component.number_of_units != null) {
		cleaned.number_of_units = component.number_of_units;
	}

	// For taxonomy fields, send the lc_name (localized name) as a string
	if (component.shape?.lc_name || component.shape?.id) {
		cleaned.shape = component.shape.lc_name || component.shape.id || '';
	}
	if (component.material?.lc_name || component.material?.id) {
		cleaned.material = component.material.lc_name || component.material.id || '';
	}
	if (component.recycling?.lc_name || component.recycling?.id) {
		cleaned.recycling = component.recycling.lc_name || component.recycling.id || '';
	}

	if (component.quantity_per_unit) {
		cleaned.quantity_per_unit = component.quantity_per_unit;
	}
	if (component.weight_measured != null) {
		cleaned.weight_measured = component.weight_measured;
	}

	return cleaned;
}

/**
 * Update packaging data for a product using the V3 PATCH API
 * @param fetch - The fetch function
 * @param code - Product barcode
 * @param packagings - Array of packaging components
 * @param packagingsComplete - Whether all packaging components have been listed (0 or 1)
 * @param packagingText - Localized packaging text (string)
 * @returns Object with data/error
 */
export async function updatePackagingsV3(
	fetch: typeof window.fetch,
	code: string,
	packagings: PackagingComponent[],
	packagingsComplete?: number,
	packagingText?: string
): Promise<{ data?: unknown; error?: string }> {
	const off = createProductsApi(fetch);
	const lc = getLanguageCode(get(preferences).locale);

	const filteredPackagings = packagings
		.map(cleanPackagingComponent)
		.filter((component) => Object.keys(component).length > 0);

	const productBody: Record<string, unknown> = {
		packagings: filteredPackagings
	};

	if (packagingsComplete != null) {
		productBody.packagings_complete = packagingsComplete;
	}

	if (packagingText != null) {
		productBody[`packaging_text_${lc}`] = packagingText;
	}

	const { data, error } = await off.apiv3.client.PATCH('/api/v3/product/{code}', {
		params: { path: { code } },
		body: {
			lc,
			fields: 'updated',
			product: productBody
		}
	});

	if (error) {
		return { error: `Failed to update packagings: ${JSON.stringify(error)}` };
	}

	return { data };
}

/**
 * Update the obsolete status of a product (moderator-only action).
 * @param fetch - The fetch function
 * @param code - Product barcode
 * @param obsolete - Whether the product is obsolete ('on' or '')
 */
export async function updateObsoleteStatusV3(
	fetch: typeof window.fetch,
	code: string,
	obsolete: 'on' | ''
): Promise<{ data?: unknown; error?: string }> {
	// TODO: switch to `updateObsoleteStatus` from SDK
	const off = createProductsApi(fetch);
	const lc = getLanguageCode(get(preferences).locale);

	const { data, error } = await off.apiv3.client.PATCH('/api/v3/product/{code}', {
		params: { path: { code } },
		body: {
			lc,
			fields: 'obsolete',
			product: {
				obsolete
			}
		}
	});

	if (error) {
		return { error: `Failed to update obsolete status: ${JSON.stringify(error)}` };
	}

	return { data };
}

/** Tag fields the v3 API can add values to with `<field>_tags_add`. Packaging is not one of them. */
export type V3AddableTagField = Exclude<BulkTagField, 'packaging'>;

/**
 * Add values to a tag field of a product (e.g. categories, labels, stores) without touching anything else.
 *
 * Uses the v3 `<field>_tags_add` field, which keeps the existing values.
 * Do not use `addOrEditProductV2` for this: it sends every main field, and empty
 * values in those fields would erase the product's data.
 * @param fetch - The fetch function
 * @param code - The barcode of the product
 * @param field - The tag field, e.g. "categories"
 * @param entries - Values to add, e.g. "en:green-teas" or "Green teas" in the `tagsLc` language
 * @param tagsLc - The language of entries that have no language prefix
 * @param comment - The edit comment saved in the product history
 * @returns An object with `error` set when the server did not apply the change
 */
export async function addTagsV3(
	fetch: typeof window.fetch,
	code: string,
	field: V3AddableTagField,
	entries: string[],
	tagsLc: string,
	comment: string
): Promise<{ error?: string }> {
	if (entries.length === 0) {
		return { error: 'No values to add' };
	}

	const off = createProductsApi(fetch);
	// `comment` is read by the server but missing from the SDK request type.
	const body = {
		lc: tagsLc,
		tags_lc: tagsLc,
		fields: 'none',
		comment,
		product: { [`${field}_tags_add`]: entries }
	};

	const { data, error } = await off.apiv3.client.PATCH('/api/v3/product/{code}', {
		params: { path: { code } },
		body
	});

	if (error) {
		return { error: `Failed to add ${field}: ${JSON.stringify(error)}` };
	}

	// The server answers 200 with `success_with_errors` when it ignored a field.
	const status = (data as { status?: string } | undefined)?.status;
	if (status !== 'success' && status !== 'success_with_warnings') {
		const errors = (data as { errors?: unknown } | undefined)?.errors;
		return {
			error: `Failed to add ${field} (${status ?? 'no status'}): ${JSON.stringify(errors)}`
		};
	}

	return {};
}

/**
 * Add values to the packaging field of a product without touching anything else.
 *
 * The v3 API has no `packaging_tags_add` (packaging is not a writable tags field there),
 * so this sends the v2 `add_packaging` parameter, as the OFFMassUpdate extension does.
 * Only `code`, `lc`, `comment` and `add_packaging` are posted: unlike `addOrEditProductV2`,
 * no other field is sent, so nothing can be erased.
 * @returns An object with `error` set when the server did not apply the change
 */
export async function addPackagingV2(
	fetch: typeof window.fetch,
	code: string,
	entries: string[],
	lc: string,
	comment: string
): Promise<{ error?: string }> {
	if (entries.length === 0) {
		return { error: 'No values to add' };
	}

	const fields: Record<string, string> = {
		code,
		lc,
		comment,
		add_packaging: entries.join(', ')
	};
	const form = new FormData();
	for (const [key, value] of Object.entries(fields)) form.append(key, value);

	const off = createProductsApi(fetch);
	const { data, error, response } = await off.apiv2.client.POST('/cgi/product_jqm2.pl', {
		// The SDK type asks for `user_id` and `password`, but the OAuth token added by
		// `wrapFetchWithAuth` identifies the user, as for every other write in Explorer.
		body: fields as unknown as { code: string; user_id: string; password: string },
		bodySerializer: () => form
	});

	if (error || !response.ok) {
		return { error: `Failed to add packaging: ${JSON.stringify(error ?? response.status)}` };
	}

	// The v2 API answers `status: 1` when the product was saved.
	const status = (data as { status?: number; status_verbose?: string } | undefined)?.status;
	if (status !== 1) {
		const verbose = (data as { status_verbose?: string } | undefined)?.status_verbose;
		return { error: `Failed to add packaging: ${verbose ?? 'no status'}` };
	}

	return {};
}

/**
 * Add values to any bulk-editable tag field, choosing the API that can add to it.
 * @see addTagsV3
 * @see addPackagingV2
 */
export function addToTagField(
	fetch: typeof window.fetch,
	code: string,
	field: BulkTagField,
	entries: string[],
	tagsLc: string,
	comment: string
): Promise<{ error?: string }> {
	if (field === 'packaging') {
		return addPackagingV2(fetch, code, entries, tagsLc, comment);
	}
	return addTagsV3(fetch, code, field, entries, tagsLc, comment);
}

/**
 * Fetch the ingredients list of a product, to help a moderator decide whether it belongs
 * in a bulk edit (the OFFMassUpdate extension's "i" button).
 * @returns The ingredients text in `lc` if there is one, else in the product's main language
 */
export async function getIngredientsText(
	fetch: typeof window.fetch,
	code: string,
	lc: string
): Promise<{ text?: string; error?: string }> {
	const off = createProductsApi(fetch);
	const localized = `ingredients_text_${lc}`;
	const { data, error } = await off.apiv3.client.GET('/api/v3/product/{code}', {
		params: {
			path: { code },
			query: { fields: `ingredients_text,${localized}` }
		}
	});

	if (error || !data?.product) {
		return { error: `Failed to load the ingredients: ${JSON.stringify(error ?? 'no product')}` };
	}

	const product = data.product as Record<string, unknown>;
	const text = [product[localized], product.ingredients_text].find(
		(value): value is string => typeof value === 'string' && value.trim() !== ''
	);
	return { text };
}

/**
 * Upload image using API v3.3 with base64 encoded data
 * @param barcode Product barcode
 * @param imageDataBase64 Base64 encoded image data
 * @param imagefield The type of image (optional, defaults to 'other')
 */
export async function uploadImageV3(
	fetch: typeof window.fetch,
	barcode: string,
	imageDataBase64: string,
	imagefield?: string
) {
	const off = createProductsApi(fetch);
	const lc = getLanguageCode(get(preferences).locale);
	const cc = get(preferences).country;

	return off.apiv3.uploadProductImage(barcode, {
		lc,
		cc,
		image_data_base64: imageDataBase64,
		...(imagefield && {
			selected: {
				[imagefield.split('_')[0]]: {
					[imagefield.split('_')[1] || 'en']: {}
				}
			}
		})
	});
}

/**
 * Select and crop images using API v3.3
 * @param code Product barcode
 * @param images Object containing image selections and crop parameters
 */
export async function selectAndCropImagesV3(
	fetch: typeof window.fetch,
	code: string,
	images: ImageSelectionData
): Promise<{ data?: ImageOperationResponse; error?: string }> {
	const off = createProductsApi(fetch);
	const { data, error } = await off.apiv3.selectAndCropImagesV3(code, images);

	if (error) {
		return { error: `Failed to select/crop images: ${error}` };
	}

	return { data: data as ImageOperationResponse };
}

/**
 * Unselect an image for a specific language and type
 * @param code Product barcode
 * @param imageType Image type (front, ingredients, nutrition, etc.)
 * @param language Language code (en, fr, es, etc.)
 */
export async function unselectImageV3(
	fetch: typeof window.fetch,
	code: string,
	imageType: string,
	language: string
): Promise<{ data?: ImageOperationResponse; error?: string }> {
	const images = {
		selected: { [imageType]: { [language]: null } }
	};
	return selectAndCropImagesV3(fetch, code, images);
}

export async function getProductReducedForCard(fetch: typeof window.fetch, code: string) {
	const off = createProductsApi(fetch);
	return off.getProductV3(code, { fields: [...REDUCED_FIELDS] });
}

export async function getBulkProductCards(fetch: typeof window.fetch, codes: string[]) {
	const off = createProductsApi(fetch);

	const params = new URLSearchParams({
		code: codes.join(','),
		page_size: String(codes.length),
		fields: REDUCED_FIELDS.join(',')
	});

	return off.apiv2.search(Object.fromEntries(params.entries()));
}

/**
 * Fetch the canonical product-card fields and index them by barcode.
 *
 * The Search API returns indexed taxonomy values (for example, brands as
 * `['xx:brand']`) rather than the display fields expected by <product-card>.
 */
export async function getBulkProductCardsByCode(
	fetch: typeof window.fetch,
	codes: string[]
): Promise<Record<string, ProductReduced>> {
	if (codes.length === 0) {
		return {};
	}

	const { data, error } = await getBulkProductCards(fetch, codes);
	if (error != null || data == null) {
		console.error('Error fetching canonical product-card data:', error);
		return {};
	}

	const cardsByCode: Record<string, ProductReduced> = {};
	for (const product of data.products ?? []) {
		if (product.code != null) {
			cardsByCode[product.code] = product as unknown as ProductReduced;
		}
	}

	return cardsByCode;
}

export type ProductStateBase = {
	result: {
		id: string;
		name: string;
		lc_name: string;
	};
};

export type ProductStateError = {
	field?: { id?: string; value?: string };
	impact?: { lc_name?: string; name?: string; id?: string };
	message?: { lc_name?: string; name?: string; id?: string };
};

export type ProductStateFailure = ProductStateBase & {
	status: 'failure';
	errors: ProductStateError[];
};

export type ProductStateFound<T = Product> = ProductStateBase & { product: T } & (
		| { status: 'success' }
		| { status: 'success_with_warnings'; warnings: object[] }
		| { status: 'success_with_errors'; errors: ProductStateError[] }
	);

export type ProductState<T = Product> = ProductStateBase &
	(ProductStateFound<T> | ProductStateFailure);

export type ProductAttributeForScoring = {
	id: string;
	match?: number;
	status?: string;
};

export type ProductAttributeForScoringGroup = {
	id: string;
	attributes: ProductAttributeForScoring[];
};

// Image selection and cropping types for v3.3 API
export type ImageGenerationParameters = {
	angle?: number;
	x1?: number;
	y1?: number;
	x2?: number;
	y2?: number;
	coordinates_image_size?: string;
	white_magic?: boolean | string;
	normalize?: boolean | string;
};

export type ImageSelection = {
	imgid: string;
	generation?: ImageGenerationParameters;
};

export type ImageSelectionByLanguage = {
	[language: string]: ImageSelection | null | undefined;
};

export type ImageSelectionByType = {
	[imageType: string]: ImageSelectionByLanguage;
};

export type ImageSelectionData = {
	selected: ImageSelectionByType;
};

// Response type for v3 image upload operations
export type ImageUploadResponse = {
	status: 'success' | 'failure';
	result?: {
		id: string;
		name: string;
	};
	product?: {
		code: string;
		images?: {
			uploaded?: {
				[imgid: string]: {
					imgid: number;
					sizes: {
						[size: string]: {
							h: number;
							w: number;
						};
					};
					uploaded_t: number;
					uploader: string;
				};
			};
		};
	};
	errors?: string[];
	warnings?: string[];
};

// Response type for v3.3 image operations
export type ImageOperationResponse = {
	status: 'success' | 'failure';
	result?: {
		id: string;
		name: string;
	};
	product?: {
		code: string;
		images?: Record<string, SelectedImage | RawImage>;
	};
	errors?: string[];
	warnings?: string[];
};

type LangIngredient = `ingredients_text_${string}`;
type LangProduct = `product_name_${string}`;
type LangPackagingText = `packaging_text_${string}`;
type LangGenericName = `generic_name_${string}`;

type ImageSize = {
	h: number;
	w: number;
};

export type SelectedImage = {
	angle: number;
	coordinates_image_size: string;
	geometry: string;
	imgid: string;
	normalize: string | boolean | null;
	rev: string;
	sizes: {
		100: ImageSize;
		200: ImageSize;
		400: ImageSize;
		full: ImageSize;
	};
	white_magic: string | boolean | null;
	x1: string;
	x2: string;
	y1: string;
	y2: string;
};

export type RawImage = {
	url: string;
	sizes: {
		full: ImageSize;
		100: ImageSize;
		400: ImageSize;
	};
	uploaded_t: number;
	uploader: string;
};

export type ProductDataSection = {
	created_t: number;
	creator: string;
	last_modified_t: number;
	last_editor: string;
	editors_tags?: string[];
	last_checked_t?: number;
	checkers_tags?: string[];
	states_hierarchy?: string[];
};

export type Product = ProductDataSection & {
	knowledge_panels: KnowledgePanels;
	product_name: string;
	_id: string;
	code: string;
	_keywords: string[];
	additives_n: number;
	ingredients: {
		id: string;
		percent: number;
		percent_estimate: number;
		percent_max: number;
		percent_min: number;
		text: string;
		vegan: string;
		vegetarian: string;
	}[];
	additives_tags: string[];

	ingredients_text: string;

	image_front_url: string;
	image_front_small_url: string;

	image_ingredients_url: string;
	image_ingredients_small_url: string;
	image_ingredients_thumb_url: string;

	images: Record<string, SelectedImage | RawImage>;

	image_nutrition_url: string;
	image_nutrition_small_url: string;
	image_nutrition_thumb_url: string;

	quantity: string;
	serving_size: string;
	nutriscore_grade: string;
	ecoscore_grade: string;
	nova_group: number;

	packaging?: string;
	packaging_text?: string;
	packagings?: PackagingComponent[];
	packagings_complete?: number;
	manufacturing_places: string;

	brands: string;
	brands_tags: string[];

	categories: string;
	categories_tags: string[];
	categories_hierarchy: object[];

	stores: string;
	stores_tags: string[];

	labels: string;
	labels_tags: string[];
	product_type: string;

	origins: string;
	origins_tags: string[];

	countries: string;
	countries_tags: string[];

	emb_codes: string;
	emb_codes_tags: string[];

	allergens: string;
	allergens_tags: string[];
	traces: string;
	traces_tags: string[];

	nutriments: Nutriments;

	no_nutrition_data?: boolean;
	obsolete?: string;
	obsolete_since_date?: string;

	source: {
		fields: string[];
		id: string;
		images: object[];
		import_t: number;
		manufacturer: number | string;
		name: string;
		source_licence: string;
		source_licence_url: string;
		url?: string;
	};

	link: string;

	languages_codes: {
		[lang: string]: number;
	};
	lang: string;
} & Partial<Record<LangProduct, string>> &
	Partial<Record<LangIngredient, string>> &
	Partial<Record<LangPackagingText, string>> &
	Partial<Record<LangGenericName, string>>;

export const REDUCED_FIELDS = [
	'image_front_small_url',
	'code',
	'product_name',
	'brands',
	'quantity',
	'nutriscore_grade',
	'ecoscore_grade',
	'nova_group',
	'product_type',
	'nutriments',
	'additives_n'
] as const;

export type ProductReduced = Pick<ProductV3, (typeof REDUCED_FIELDS)[number]>;

/**
 * Gets URL for a product image based on its barcode and image name
 */
export function getProductImageUrl(
	barcode: string,
	imageName: string,
	images: Record<string, SelectedImage | RawImage>
): string | null {
	const paddedBarcode = barcode.toString().padStart(13, '0');
	const match = paddedBarcode.match(/^(.{3})(.{3})(.{3})(.*)$/);
	if (!match) {
		throw new Error(`Invalid barcode format: ${paddedBarcode}`);
	}

	const path = `${match[1]}/${match[2]}/${match[3]}/${match[4]}`;
	const image = images[imageName];

	if (!image) {
		return null;
	}

	let filename;
	if ('rev' in image) {
		const rev = image.rev;
		filename = `${imageName}.${rev}.400.jpg`;
	} else {
		filename = `${imageName}.400.jpg`;
	}
	return PRODUCT_IMAGE_URL(`${path}/${filename}`);
}

export type ProductImage = {
	url: string;
	alt: string;
	type: string;
	imgid: number; // The numeric image ID for the API
	typeId: string; // The type ID for the API (front, ingredients, nutrition, packaging, other)
	uploaded_t: number; // Upload timestamp
	uploader: string; // Uploader username
};

/**
 * Select an image for a specific field.
 * @param image - The image to select.
 * @param field - The field to select the image for. It must be in the format `{IMAGE_TYPE}_{LANG}`.
 */
export function selectImage(
	fetch: typeof window.fetch,
	code: string,
	imgid: ProductImage,
	field: string
) {
	const off = createProductsApi(fetch);
	// @ts-expect-error - cropdata should not be mandatory
	return off.cropImage(code, imgid, field, {});
}

/**
 * Convert a File to base64 string
 * @param file The file to convert
 * @returns Promise that resolves to base64 string
 */
export function fileToBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === 'string') {
				// Remove the data URL prefix (e.g., "data:image/jpeg;base64,")
				const parts = reader.result.split(',');

				if (parts.length < 2 || parts[1].trim() === '') {
					reject(new Error('Invalid file format for base64 conversion'));
					return;
				}

				resolve(parts[1]);
			} else {
				reject(new Error('Failed to convert file to base64'));
			}
		};
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

/**
 * Create image selection data for a single image without cropping
 * @param imageType The type of image (front, ingredients, nutrition, etc.)
 * @param language The language code
 * @param imgid The image ID (string or number)
 */
export function createSimpleImageSelection(
	imageType: string,
	language: string,
	imgid: string | number
): ImageSelectionData {
	return {
		selected: {
			[imageType]: {
				[language]: {
					imgid: imgid.toString()
				}
			}
		}
	};
}

/**
 * Create image selection data with cropping parameters
 * @param imageType The type of image (front, ingredients, nutrition, etc.)
 * @param language The language code
 * @param imgid The image ID (string or number)
 * @param cropParams The cropping parameters
 */
export function createImageSelectionWithCrop(
	imageType: string,
	language: string,
	imgid: string | number,
	cropParams: ImageGenerationParameters
): ImageSelectionData {
	return {
		selected: {
			[imageType]: {
				[language]: {
					imgid: imgid.toString(),
					generation: cropParams
				}
			}
		}
	};
}
