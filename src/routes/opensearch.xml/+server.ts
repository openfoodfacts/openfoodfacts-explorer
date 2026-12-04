import type { RequestHandler } from '@sveltejs/kit';
import { getOpenSearchXml } from '#lib/opensearch.js';
import { resolveForUrl } from '#lib/paths.js';

export const GET: RequestHandler = async ({ url }) => {
	// Keeps the location prefix, like /world-fr/search
	const searchPath = resolveForUrl(url, '/search');
	const xml = getOpenSearchXml(url.origin, searchPath);

	return new Response(xml, {
		headers: { 'Content-Type': 'application/opensearchdescription+xml' }
	});
};
