import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import { getStaticPageContent, getStaticPageUrl } from '#lib/api/staticPages.js';
import { getLocale } from '#lib/i18n/index.js';
import { parseUrlLocation } from '#lib/url-location.js';
import { getLanguageCode } from '#lib/settings.js';

// Shown inside Explorer; staticPages.ts adapts the parts that need the main site's scripts
const NATIVE_PAGES = new Set([
	'privacy',
	'legal',
	'terms-of-use',
	'code-of-conduct',
	'who-we-are',
	'open-food-facts-vision-mission-values-and-programs',
	'discover',
	'contribute',
	'producers',
	'faq',
	'data'
]);

// These run their own scripts (filters, search, forms), so they only work on the main site
const MAIN_SITE_PAGES = new Set(['partners', 'presskit']);

export const load: PageLoad = async ({ fetch, params, url, parent }) => {
	const language = getLanguageCode(parseUrlLocation(url.pathname)?.language ?? getLocale());
	if (MAIN_SITE_PAGES.has(params.id)) {
		redirect(307, getStaticPageUrl(params.id, language).href, { external: true });
	}
	if (!NATIVE_PAGES.has(params.id)) {
		return { content: null, language };
	}
	// The layout loads the translations that the content's labels need
	await parent();
	return { content: await getStaticPageContent(fetch, params.id, language), language };
};
