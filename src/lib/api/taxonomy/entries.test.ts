import { describe, expect, it, vi } from 'vitest';
import { getTaxonomyNames } from './entries';

type Names = Record<string, Record<string, string>>;

/** A stand-in for the taxonomy API: only the asked tags and languages come back. */
function taxonomyApi(taxonomy: Names) {
	return vi.fn<typeof globalThis.fetch>(async (input) => {
		// The real API refuses long URLs
		if (String(input).length > 8000) return new Response('', { status: 414 });
		const params = new URL(String(input)).searchParams;
		const languages = params.get('lc')!.split(',');
		const entries: Record<string, { name?: Record<string, string> }> = {};
		for (const tag of params.get('tags')!.split(',')) {
			entries[tag] = {};
			if (taxonomy[tag]) {
				const names = Object.entries(taxonomy[tag]).filter(([lc]) => languages.includes(lc));
				entries[tag].name = Object.fromEntries(names);
			}
		}
		return Response.json(entries);
	});
}

describe('getTaxonomyNames', () => {
	it('leaves out tags the taxonomy does not know', async () => {
		const fetch = taxonomyApi({ 'en:italy': { en: 'Italy', it: 'Italia' } });

		const names = await getTaxonomyNames(fetch, 'countries', ['en:italy', 'en:nowhere'], 'it-IT');

		expect(names).toEqual({ 'en:italy': { name: { en: 'Italy', it: 'Italia' } } });
	});

	it('names entries that only exist in the language of their id', async () => {
		const fetch = taxonomyApi({ 'fr:pouilly-loche': { fr: 'Pouilly-Loché' } });

		const names = await getTaxonomyNames(fetch, 'categories', ['fr:pouilly-loche'], 'en');

		expect(names['fr:pouilly-loche'].name).toEqual({ fr: 'Pouilly-Loché' });
	});

	it('returns every name when there are too many tags for one request', async () => {
		// Too long for a single URL
		const tags = Array.from({ length: 500 }, (_, i) => `en:plant-based-beverage-${i}`);
		const fetch = taxonomyApi(Object.fromEntries(tags.map((tag) => [tag, { en: tag }])));

		const names = await getTaxonomyNames(fetch, 'categories', tags, 'en');

		expect(Object.keys(names)).toEqual(tags);
	});

	it('fails when the API fails', async () => {
		const fetch = vi.fn(async () => new Response('', { status: 503 }));

		await expect(getTaxonomyNames(fetch, 'labels', ['en:organic'], 'en')).rejects.toThrow('503');
	});
});
