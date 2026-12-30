import { redirect } from '@sveltejs/kit';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';
import { getStaticPageContent, getStaticPageUrl } from '#lib/api/staticPages.js';
import { getLocale } from '#lib/i18n/index.js';
import { getProPlatformUrl } from '#lib/const.js';
import { parseUrlLocation } from '#lib/url-location.js';
import { getLanguageCode, preferences } from '#lib/settings.js';

// Text, headings and tables only, so they survive sanitizing intact
const NATIVE_PAGES = new Set([
	'privacy',
	'legal',
	'terms-of-use',
	'code-of-conduct',
	'who-we-are',
	'open-food-facts-vision-mission-values-and-programs',
	'discover',
	'contribute'
]);

// These run their own scripts (filters, search, forms), so they only work on the main site
const MAIN_SITE_PAGES = new Set(['data', 'faq', 'partners', 'presskit']);

export const load: PageLoad = async ({ fetch, params, url }) => {
	const location = parseUrlLocation(url.pathname);
	const language = getLanguageCode(location?.language ?? getLocale());
	if (params.id === 'producers') {
		const country = location?.country ?? get(preferences).country;
		redirect(301, getProPlatformUrl(country, language), { external: true });
	}
	if (MAIN_SITE_PAGES.has(params.id)) {
		redirect(307, getStaticPageUrl(params.id, language).href, { external: true });
	}
	if (!NATIVE_PAGES.has(params.id)) {
		return { content: null, language };
	}
	return { content: await getStaticPageContent(fetch, params.id, language), language };
};
