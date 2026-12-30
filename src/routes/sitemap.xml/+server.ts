import { error } from '@sveltejs/kit';
import { SEO_CANONICAL_TARGET } from '$app/env/public';
import { createSearchApi } from '#lib/api/search.js';
import { explorerUrl } from '#lib/canonical/shared.js';
import { resolveForUrl } from '#lib/paths.js';
import type { RequestHandler } from './$types';

// The search API returns at most 10,000 results per query.
const MAX_PRODUCTS = 10_000;
const MAX_AGE_SECONDS = 86_400;
// A stale copy served after a failed refresh must not stay in downstream caches for a day.
const STALE_MAX_AGE_SECONDS = 300;
// After a failed build, do not query the Search API again for this long, so crawler
// traffic does not add load to a service that is already struggling.
const RETRY_COOLDOWN_SECONDS = 60;
// The full query normally takes 5 to 8 seconds.
const SEARCH_TIMEOUT_MS = 30_000;

// The latest build (shared by concurrent requests) and the last one that succeeded.
let cached: { at: number; body: Promise<string> } | undefined;
let lastGood: string | undefined;
let failedAt: number | undefined;

const XML_ESCAPES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&apos;'
};

// URL#href leaves `&` and `'` as they are, and they are not valid raw in XML text.
const escapeXml = (text: string) => text.replace(/[&<>"']/g, (char) => XML_ESCAPES[char]);

async function buildSitemap(fetch: typeof globalThis.fetch) {
	const signal = AbortSignal.timeout(SEARCH_TIMEOUT_MS);
	const fetchWithTimeout: typeof globalThis.fetch = async (input, init) => {
		const response = await fetch(new Request(input, { ...init, signal }));
		// Garbage collection can detach the request from the signal, so tie the body to it as well.
		const body = response.body?.pipeThrough(new TransformStream(), { signal });
		return new Response(body, response);
	};
	const searchApi = createSearchApi(fetchWithTimeout);
	const search = searchApi.searchGet({
		q: '',
		sort_by: '-unique_scans_n',
		page_size: MAX_PRODUCTS,
		fields: 'code'
	});
	// For the same reason, do not rely on the cancelled request to end the wait.
	const timedOut = new Promise<never>((_, reject) => {
		signal.addEventListener('abort', () => reject(signal.reason));
	});
	const { data } = await Promise.race([search, timedOut]);
	if (!data || !('hits' in data)) throw new Error('Search API unavailable');

	// Skip malformed records, and never publish a sitemap with no products
	// (e.g. while the index reloads): it would be cached for a whole day.
	const codes = data.hits.map(({ code }) => String(code ?? '')).filter(Boolean);
	if (!codes.length) throw new Error('Search API returned no products');

	// Other languages are reached through each page's hreflang alternates.
	const home = explorerUrl('/world-en');
	const productUrl = (barcode: string) =>
		explorerUrl(resolveForUrl(home, '/products/[barcode]', { barcode })).href;
	const urls = [home.href, ...codes.map(productUrl)];
	return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `<url><loc>${escapeXml(url)}</loc></url>`).join('\n')}
</urlset>
`;
}

export const GET: RequestHandler = async ({ fetch }) => {
	if (SEO_CANONICAL_TARGET !== 'explorer') error(404);

	let xml: string;
	let maxAge = MAX_AGE_SECONDS;
	try {
		// Cache the promise so concurrent requests share one slow search query.
		if (!cached || Date.now() - cached.at > MAX_AGE_SECONDS * 1000) {
			if (failedAt !== undefined && Date.now() - failedAt < RETRY_COOLDOWN_SECONDS * 1000) {
				throw new Error('Search API unavailable, retrying later');
			}
			const body = buildSitemap(fetch);
			cached = { at: Date.now(), body };
			body.then(
				(built) => {
					lastGood = built;
					failedAt = undefined;
				},
				() => {
					// Drop the failed build; the next request retries once the cooldown is over
					failedAt = Date.now();
					if (cached?.body === body) cached = undefined;
				}
			);
		}
		xml = await cached.body;
	} catch {
		// A failed refresh should not turn into a 502 for crawlers: serve the last good sitemap.
		// With nothing to fall back on, report an upstream failure (the cause stays out of the response).
		if (lastGood === undefined) error(502, 'Search API unavailable');
		xml = lastGood;
		maxAge = STALE_MAX_AGE_SECONDS;
	}
	return new Response(xml, {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': `public, max-age=${maxAge}`
		}
	});
};
