import { QueryApi } from '@openfoodfacts/openfoodfacts-nodejs';
import { PUBLIC_QUERY_BASE_URL } from '$app/env/public';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ fetch }) => ({
	// The contributors facet groups products by their creator.
	contributorCount: PUBLIC_QUERY_BASE_URL
		? new QueryApi(fetch, { baseUrl: PUBLIC_QUERY_BASE_URL })
				.countFacetValues('creator')
				.catch(() => null)
		: null
});
