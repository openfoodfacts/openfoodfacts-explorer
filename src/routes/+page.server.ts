import { getFacet } from '#lib/api/facets.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ fetch }) => ({
	contributorCount: getFacet(fetch, 'contributors', { pageSize: 1 })
		.then(({ count }) => count)
		.catch(() => null)
});
