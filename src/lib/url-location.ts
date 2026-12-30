import ISO31661 from 'iso-3166-1';
import ISO6391 from 'iso-639-1';
import { availableLocales } from '#lib/i18n/locales.js';
import { getLanguageCode } from '#lib/settings.js';

/**
 * We use the first segment of the URL to encode the location (language and country) for the current page.
 *
 * The segment is in the format `country-language`, where `language` is an ISO 639-1 code or an available locale's language code
 * and `country` is a two-letter ISO 3166-1 alpha-2 code or `world`.
 *
 * Examples:
 * - `/world-en/...` for English (world)
 * - `/world-fr/...` for French (world)
 *
 * The location segment is required for all pages, and is stripped before SvelteKit matches the route.
 */

/** Location encoded in the required first URL segment (for example `world-en`). */
export type UrlLocation = {
	language: string;
	country: string;
};

const LOCATION_SEGMENT = /^(world|[a-z]{2})-([a-z]{2,3})$/i;
const LANGUAGE_CODES = new Set([
	...ISO6391.getAllCodes(),
	...availableLocales.map((locale) => locale.split('-')[0].toLowerCase())
]);
const COUNTRY_CODES = new Set(ISO31661.all().map(({ alpha2 }) => alpha2.toLowerCase()));

export function parseUrlLocation(pathname: string): UrlLocation | undefined {
	const segment = pathname.split('/')[1];
	if (!segment) return undefined;

	const match = LOCATION_SEGMENT.exec(segment);
	if (!match) return undefined;
	const country = match[1].toLowerCase();
	const language = match[2].toLowerCase();
	if (!LANGUAGE_CODES.has(language)) return undefined;
	if (country !== 'world' && !COUNTRY_CODES.has(country)) return undefined;

	return {
		language,
		country: country === 'world' ? 'world' : country.toUpperCase()
	};
}

/** Create the URL segment for a saved language and country preference. */
export function formatUrlLocation(country: string, language: string): string {
	return `${country.toLowerCase()}-${language.toLowerCase()}`;
}

/** Remove the required leading location segment before SvelteKit matches the route. */
export function stripUrlLocation(pathname: string): string {
	if (!parseUrlLocation(pathname)) return pathname;
	const nextSlash = pathname.indexOf('/', 1);
	return nextSlash < 0 ? '/' : pathname.slice(nextSlash);
}

export const PRO_PLATFORM_URL = 'https://world.pro.openfoodfacts.org/';

const PRO_SUBDOMAIN_PART = /^(world|[a-z]{2,3})$/;

/** Build the localized Open Food Facts Pro platform URL for a country and language. */
export function getProPlatformUrl(country = 'world', language = 'en'): string {
	const rawCountry = country.trim().toLowerCase();
	const normalizedCountry = rawCountry === 'gb' ? 'uk' : rawCountry;
	const cc = PRO_SUBDOMAIN_PART.test(normalizedCountry) ? normalizedCountry : 'world';

	const rawLanguage = language.replaceAll('_', '-').split('-')[0]?.trim().toLowerCase() ?? '';
	const lc = PRO_SUBDOMAIN_PART.test(rawLanguage) ? rawLanguage : 'en';

	if (cc === 'world' && lc === 'en') {
		return PRO_PLATFORM_URL;
	}
	const subdomain = cc === lc ? cc : `${cc}-${lc}`;
	return `https://${subdomain}.pro.openfoodfacts.org/`;
}

/** Resolve the localized Pro platform URL from the active route prefix or saved preferences. */
export function resolveProPlatformUrl(
	pathname: string,
	preferredCountry?: string,
	preferredLocale?: string
): string {
	const location = parseUrlLocation(pathname);
	const country = location?.country ?? preferredCountry ?? 'world';
	const language = location?.language ?? getLanguageCode(preferredLocale);
	return getProPlatformUrl(country, language);
}
