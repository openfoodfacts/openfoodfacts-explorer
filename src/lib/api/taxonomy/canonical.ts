import { createProductsApi } from '../product';

type CanonicalTag = { tag: string; exists_in_taxonomy?: boolean };

/** The known taxonomy tag id of an unprefixed or localized facet value, when it differs from the value. */
export async function getCanonicalTagId(
	fetch: typeof window.fetch,
	facet: string,
	value: string,
	lang: string
): Promise<string | undefined> {
	if (/[:,]/.test(value)) return undefined;
	try {
		const { data } = await createProductsApi(fetch).apiv3.client.GET(
			'/api/v3/taxonomy_canonicalize_tags',
			{
				params: {
					query: { tagtype: facet.replaceAll('-', '_'), local_tags_list: value, lc: lang }
				}
			}
		);
		const tag = (data as { canonical_tags?: CanonicalTag[] } | undefined)?.canonical_tags?.[0];
		// Language-less ids (brands) are still stored both with and without `xx:`.
		if (!tag?.exists_in_taxonomy || tag.tag === value || tag.tag.startsWith('xx:')) {
			return undefined;
		}
		return tag.tag;
	} catch {
		return undefined;
	}
}
