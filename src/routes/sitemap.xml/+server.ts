import { error } from '@sveltejs/kit';
import { SEO_CANONICAL_TARGET } from '$app/env/public';
import { createSearchApi } from '#lib/api/search.js';
import { explorerUrl } from '#lib/canonical/shared.js';
import { resolveForUrl } from '#lib/paths.js';
import type { RequestHandler } from './$types';

// The search API returns at most 10,000 results per query.
const MAX_PRODUCTS = 10_000;
const MAX_AGE_SECONDS = 86_400;

let cached: { at: number; body: Promise<string> } | undefined;

async function buildSitemap(fetch: typeof globalThis.fetch) {
	const { data } = await createSearchApi(fetch).searchGet({
		q: '',
		sort_by: '-unique_scans_n',
		page_size: MAX_PRODUCTS,
		fields: 'code'
	});
	if (!data || !('hits' in data)) error(502, 'Search API unavailable');

	const home = explorerUrl('/world-en');
	const urls = [
		home.href,
		...data.hits.map(
			({ code }) =>
				explorerUrl(resolveForUrl(home, '/products/[barcode]', { barcode: String(code) })).href
		)
	];
	return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `<url><loc>${url}</loc></url>`).join('\n')}
</urlset>
`;
}

/** Home page and most scanned products, in English for the world; hreflang alternates on each page list the other languages. */
export const GET: RequestHandler = async ({ fetch }) => {
	if (SEO_CANONICAL_TARGET !== 'explorer') error(404);

	// Each build is one ~8 s search query: concurrent requests share it, and it is kept for the cache lifetime.
	if (!cached || Date.now() - cached.at > MAX_AGE_SECONDS * 1000) {
		const body = buildSitemap(fetch);
		cached = { at: Date.now(), body };
		body.catch(() => {
			if (cached?.body === body) cached = undefined;
		});
	}
	return new Response(await cached.body, {
		headers: {
			'Content-Type': 'application/xml',
			'Cache-Control': `public, max-age=${MAX_AGE_SECONDS}`
		}
	});
};
