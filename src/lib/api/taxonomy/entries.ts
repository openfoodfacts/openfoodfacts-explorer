import type { LocalizedString } from '@openfoodfacts/openfoodfacts-nodejs';
import { API_HOST } from '#lib/const.js';

// The API answers 414 when the URL gets too long, somewhere between 250 and 500 tags
const TAGS_PER_REQUEST = 100;

export type TaxonomyNames = Record<string, { name: LocalizedString }>;

/**
 * The names of some tags of a taxonomy, without downloading the whole file.
 *
 * Use it in universal loads: SvelteKit copies every response they fetch into the HTML,
 * and full taxonomies are megabytes.
 *
 * @returns the tags that are in the taxonomy; unknown ones are left out
 */
export async function getTaxonomyNames(
	fetch: typeof globalThis.fetch,
	tagtype: string,
	tags: string[],
	lang: string
): Promise<TaxonomyNames> {
	const uniqueTags = [...new Set(tags)];
	const locale = lang.replaceAll('_', '-').toLowerCase();

	const requests = [];
	for (let start = 0; start < uniqueTags.length; start += TAGS_PER_REQUEST) {
		const batch = uniqueTags.slice(start, start + TAGS_PER_REQUEST);

		// The API only returns the languages asked for. Some entries are only named in the
		// language of their id, like fr:pouilly-loche, so ask for that one too.
		const languages = new Set([locale, locale.split('-')[0], 'en']);
		for (const tag of batch) {
			const prefix = /^([a-z]{2}):/.exec(tag)?.[1];
			if (prefix) languages.add(prefix);
		}

		const params = new URLSearchParams({
			tagtype,
			tags: batch.join(','),
			fields: 'name',
			lc: [...languages].join(',')
		});
		requests.push(fetchNames(fetch, tagtype, params));
	}

	const names: TaxonomyNames = {};
	for (const entries of await Promise.all(requests)) {
		for (const [tag, entry] of Object.entries(entries)) {
			// An unknown tag comes back as an empty object
			if (entry.name) names[tag] = { name: entry.name };
		}
	}
	return names;
}

async function fetchNames(
	fetch: typeof globalThis.fetch,
	tagtype: string,
	params: URLSearchParams
): Promise<Record<string, { name?: LocalizedString }>> {
	const response = await fetch(`${API_HOST}/api/v2/taxonomy?${params}`);
	if (!response.ok) {
		throw new Error(`Failed to fetch ${tagtype} names: ${response.status}`);
	}
	return response.json();
}
