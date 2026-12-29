import type { KnowledgePanels } from './knowledgepanels';
import type {
	FacetResponse,
	FacetSortOption as ProductFacetsSortOption
} from '@openfoodfacts/openfoodfacts-nodejs';
import { API_HOST } from '#lib/const.js';
import { wrapFetchWithAuth } from '#lib/stores/auth.js';
import { OpenFoodFacts } from '@openfoodfacts/openfoodfacts-nodejs';
import { createProductsApi } from './product';

export class FacetHttpError extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.name = 'FacetHttpError';
		this.status = status;
	}
}

function createFacetClient(fetch: typeof window.fetch) {
	const authedFetch = wrapFetchWithAuth(fetch);
	const facetFetch: typeof window.fetch = async (input, init) => {
		const response = await authedFetch(input, init);
		if (!response.ok) {
			throw new FacetHttpError(response.status, `Facet request failed: HTTP ${response.status}`);
		}
		return response;
	};
	return new OpenFoodFacts(facetFetch, { host: API_HOST });
}

export type FacetSortOption = ProductFacetsSortOption;

export const FACETS_SORT_OPTIONS = [
	'last_modified_t',
	'popularity',
	'environmental_score_score',
	'created_t',
	'nutriscore_score'
] as const satisfies readonly FacetSortOption[];

export type FacetPair = { facet: string; value: string };

/**
 * Turn path parts into facet/value pairs.
 *
 * @returns the pairs, or null when a facet has no value, a part is empty or a facet repeats
 */
function partsToPairs(parts: string[]): FacetPair[] | null {
	// Every facet needs a value after it
	if (parts.length % 2 !== 0) {
		return null;
	}
	if (parts.includes('')) {
		return null;
	}

	const pairs: FacetPair[] = [];
	const seenFacets: string[] = [];
	for (let i = 0; i < parts.length; i += 2) {
		const facet = parts[i];
		const value = parts[i + 1];

		// The same facet twice, like brands/a/brands/b, is not allowed
		if (seenFacets.includes(facet)) {
			return null;
		}
		seenFacets.push(facet);

		pairs.push({ facet: facet, value: value });
	}
	return pairs;
}

/**
 * Read the facet/value pairs of a facet value page, e.g. /facets/brands/ferrero/categories/en:spreads.
 *
 * @param path the path after /facets, such as "brands/ferrero/categories/en:spreads"
 * @returns at least one pair, or null when the path is not made of facet/value pairs
 */
export function getFacetPairs(path: string): FacetPair[] | null {
	const parts = path.split('/');
	const pairs = partsToPairs(parts);
	if (pairs == null) {
		return null;
	}
	if (pairs.length === 0) {
		return null;
	}
	return pairs;
}

export type FacetList = { pairs: FacetPair[]; listFacet: string };

/**
 * Read a facet list path, which lists the values of one facet, either for all products
 * (/facets/brands) or for the products of some pairs (/facets/brands/ferrero/categories).
 *
 * @param path the path after /facets, such as "brands" or "brands/ferrero/categories"
 * @returns the pairs (empty for a plain facet) and the facet to list, or null for an invalid path
 */
export function getFacetList(path: string): FacetList | null {
	const parts = path.split('/');

	// The last part is the facet to list, the parts before it are the pairs
	const listFacet = parts[parts.length - 1];
	if (listFacet === '') {
		return null;
	}
	const pairParts = parts.slice(0, parts.length - 1);

	const pairs = partsToPairs(pairParts);
	if (pairs == null) {
		return null;
	}

	// Listing a facet that is already filtered on would only show its own value
	for (const pair of pairs) {
		if (pair.facet === listFacet) {
			return null;
		}
	}
	return { pairs, listFacet };
}

// Build the page path for facet/value pairs
export function getFacetPairsPath(pairs: FacetPair[]): string {
	let path = '/facets';
	for (const pair of pairs) {
		path += `/${encodeURIComponent(pair.facet)}/${encodeURIComponent(pair.value)}`;
	}
	return path;
}

/**
 * Load the products matching every facet/value pair from Product Opener.
 * Used for nested facet pages when Query is not available.
 */
export async function getProductsForFacetFilter(
	fetch: typeof window.fetch,
	filter: Record<string, string>,
	opts: { page: number; pageSize: number; sortBy?: FacetSortOption }
) {
	const client = createProductsApi(fetch);
	const sortBy = opts.sortBy ?? 'last_modified_t';
	const params: Record<string, string> = {
		...filter,
		page: String(opts.page),
		page_size: String(opts.pageSize),
		sort_by: sortBy
	};

	const { data, error } = await client.apiv2.search(params);
	if (!data) throw new Error(`Facet search failed: ${error || 'unknown error'}`);
	return data;
}

export async function getFacet(
	fetch: typeof window.fetch,
	facet: string,
	opts?: { page?: number; pageSize?: number; sortBy?: FacetSortOption }
) {
	return createFacetClient(fetch).getFacet(facet, opts);
}

/**
 * Load the values of a facet for the products of some pairs from Product Opener,
 * e.g. /facets/brands/ferrero/categories.json. Used when Query is not available.
 */
export async function getFacetForPairs(
	fetch: typeof window.fetch,
	list: FacetList,
	opts: { page: number; pageSize: number }
): Promise<FacetResponse> {
	const params = new URLSearchParams({
		page: String(opts.page),
		page_size: String(opts.pageSize)
	});
	const path = `${getFacetPairsPath(list.pairs)}/${encodeURIComponent(list.listFacet)}`;

	const response = await wrapFetchWithAuth(fetch)(`${API_HOST}${path}.json?${params}`);
	if (!response.ok) {
		throw new FacetHttpError(response.status, `Facet request failed: HTTP ${response.status}`);
	}
	return (await response.json()) as FacetResponse;
}

export async function getFacetValue(
	fetch: typeof window.fetch,
	facet: string,
	value: string,
	opts: { page?: number; pageSize?: number; sortBy?: FacetSortOption }
) {
	return createFacetClient(fetch).getFacetValue(facet, value, opts);
}

export type DataQualityErrorTag = { id: string; name: string; products: number };

/**
 * The data quality errors found in the products edited by a user, most frequent first.
 * A second facet level lists the values of that facet (error types with their number of
 * products), not products, so the SDK's `getFacetValue` typing does not apply.
 */
export async function getEditorDataQualityErrors(
	fetch: typeof window.fetch,
	editor: string,
	pageSize: number
): Promise<{ count: number; tags: DataQualityErrorTag[] }> {
	const params = new URLSearchParams({ page: '1', page_size: `${pageSize}` });
	const response = await fetch(
		`${API_HOST}/facets/editors/${encodeURIComponent(editor)}/data-quality-errors.json?${params}`
	);
	if (!response.ok) {
		throw new Error(
			`Failed to fetch data quality errors: ${response.status} ${response.statusText}`
		);
	}
	return await response.json();
}

const FACETS_KP_HOST = 'https://facets-kp.openfoodfacts.org';

export type FacetKnowledgePanelResponse = {
	knowledge_panels: KnowledgePanels;
};

export async function getFacetKnowledgePanels(
	fetch: typeof window.fetch,
	facet: string,
	value?: string
) {
	const params = new URLSearchParams({
		facet_tag: facet
	});
	if (value) {
		params.set('value_tag', value);
	}

	const response = await fetch(`${FACETS_KP_HOST}/knowledge_panel?${params}`);
	if (!response.ok) {
		throw new Error(
			`Failed to fetch facet knowledge panels: ${response.status} ${response.statusText}`
		);
	}
	return (await response.json()) as FacetKnowledgePanelResponse;
}

// Product Opener names tag types like the product fields, e.g. packager-codes are emb_codes.
const facetTagType = (facet: string) =>
	facet === 'packager-codes' ? 'emb_codes' : facet.replaceAll('-', '_');

export async function getTagKnowledgePanels(
	fetch: typeof window.fetch,
	facet: string,
	value: string,
	lc: string
): Promise<KnowledgePanels> {
	// The SDK's query type only lists lc and cc.
	const query = { lc, activate_knowledge_panel_nova_unknown: 1 };
	const { data, error } = await createProductsApi(fetch).apiv3.getTagKnowledgePanels(
		facetTagType(facet),
		value,
		query
	);
	if (error) throw new Error(`Failed to fetch tag knowledge panels: ${JSON.stringify(error)}`);
	const tagData = data as { tag?: { knowledge_panels?: KnowledgePanels } } | undefined;
	return tagData?.tag?.knowledge_panels ?? {};
}
