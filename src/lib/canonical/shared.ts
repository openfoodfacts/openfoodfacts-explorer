import { ORIGIN, PUBLIC_OFF_BASE_URL, SEO_CANONICAL_TARGET } from '$app/env/public';
import ISO6391 from 'iso-639-1';
import { availableLocales } from '#lib/i18n/locales.js';
import {
	formatUrlLocation,
	parseUrlLocation,
	stripUrlLocation,
	type UrlLocation
} from '#lib/url-location.js';

/** Base URL of the configured Product Opener site for the request's country and language. */
export function openerBaseUrl({ country, language }: UrlLocation) {
	// Product Opener uses UK in its country taxonomy for the ISO country GB.
	const subdomain = formatUrlLocation(country === 'GB' ? 'UK' : country, language);
	const url = new URL(PUBLIC_OFF_BASE_URL || 'https://world.openfoodfacts.org');
	url.hostname = url.hostname.replace(/^world\./, `${subdomain}.`);
	return url;
}

/** Public HTTPS origin of this site, required by the explorer canonical strategy. */
export function explorerOrigin() {
	if (!ORIGIN?.startsWith('https://')) {
		throw new Error('ORIGIN must be the public HTTPS origin when SEO_CANONICAL_TARGET is explorer');
	}
	return ORIGIN;
}

/** Absolute URL on this website for a path that already has its location prefix. */
export function explorerUrl(path: string) {
	return new URL(path, explorerOrigin());
}

/**
 * Pick the canonical URL, and in explorer mode its hreflang alternates, following `SEO_CANONICAL_TARGET`.
 *
 * Both strategies are lazy: `explorer` is only called (and so only needs a valid `ORIGIN`) when
 * that target is configured. Pages without a location segment get no canonical.
 */
export function canonicalSeo(
	url: URL,
	strategies: {
		opener: (location: UrlLocation) => string | undefined;
		explorer: () => string;
	}
) {
	const location = parseUrlLocation(url.pathname);
	if (!location) return {};

	if (SEO_CANONICAL_TARGET === 'product-opener')
		return { canonicalUrl: strategies.opener(location) };

	const canonicalUrl = strategies.explorer();
	return { canonicalUrl, alternates: alternateUrls(canonicalUrl, location) };
}

const HREFLANG_LANGUAGES = [
	...new Set(availableLocales.map((locale) => locale.split('-')[0].toLowerCase()))
].filter((language) => ISO6391.validate(language));

export type Alternate = { hreflang: string; href: string };

/** The same page in every UI language for the request's country, plus `x-default` in English. */
export function alternateUrls(canonicalUrl: string, { country }: UrlLocation): Alternate[] {
	const hrefFor = (language: string) => {
		const url = new URL(canonicalUrl);
		url.pathname = `/${formatUrlLocation(country, language)}${stripUrlLocation(url.pathname)}`;
		return url.href;
	};
	return [
		...HREFLANG_LANGUAGES.map((language) => ({
			hreflang: country === 'world' ? language : `${language}-${country}`,
			href: hrefFor(language)
		})),
		{ hreflang: 'x-default', href: hrefFor('en') }
	];
}
