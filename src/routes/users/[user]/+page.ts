import { getFacetValueCards } from '#lib/api/facets.js';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params }) => {
	const { user } = params;

	const contributorResponse = getFacetValueCards(fetch, 'contributors', user).catch(() => {
		error(500, `Unable to load "contributors" facet for user "${user}"`);
	});
	const editorResponse = getFacetValueCards(fetch, 'editors', user).catch(() => {
		error(500, `Unable to load "editors" facet for user "${user}"`);
	});
	const photographerResponse = getFacetValueCards(fetch, 'photographers', user).catch(() => {
		error(500, `Unable to load "photographers" facet for user "${user}"`);
	});

	const [contributorData, editorData, photographerData] = await Promise.all([
		contributorResponse,
		editorResponse,
		photographerResponse
	]);

	return {
		user,
		contributor: contributorData,
		editor: editorData,
		photographer: photographerData
	};
};
