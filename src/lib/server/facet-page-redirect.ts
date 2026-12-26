import { stripUrlLocation } from '#lib/url-location.js';

const PAGE_SEGMENT = /^[1-9]\d*$/;

/** Return a query-parameterized facet destination when a page number is in the path. */
export function facetPageRedirect(url: URL): string | undefined {
	const segments = stripUrlLocation(url.pathname).split('/').filter(Boolean);
	if (segments[0] !== 'facets') return undefined;

	const rest = segments.slice(1);
	if (rest.length < 3 || rest.length % 2 === 0) return undefined;

	const last = rest[rest.length - 1];
	if (!PAGE_SEGMENT.test(last) || !Number.isSafeInteger(Number(last))) return undefined;

	const pathSegments = url.pathname.split('/').filter(Boolean);
	const destinationPath = `/${pathSegments.slice(0, -1).join('/')}`;

	const searchParams = new URLSearchParams(url.searchParams);
	if (last === '1') {
		searchParams.delete('page');
	} else {
		searchParams.set('page', last);
	}
	const query = searchParams.toString();
	return query ? `${destinationPath}?${query}` : destinationPath;
}
