import { describe, expect, it, vi } from 'vitest';
import { getTagKnowledgePanels } from './facets';

describe('getTagKnowledgePanels', () => {
	const call = async (facet: string, value: string) => {
		const panels = { root: { elements: [] } };
		const fetch = vi.fn(async () => Response.json({ tag: { knowledge_panels: panels } }));
		const result = await getTagKnowledgePanels(fetch, facet, value, 'fr');
		const input = (fetch.mock.calls[0] as unknown[])[0];
		return { url: new URL(input instanceof Request ? input.url : String(input)), result, panels };
	};

	it('requests the tag panels with the server tag type and returns them', async () => {
		const { url, result, panels } = await call('nova-groups', 'unknown');
		expect(url.pathname).toBe('/api/v3/tag/nova_groups/unknown');
		expect(url.searchParams.get('lc')).toBe('fr');
		expect(url.searchParams.get('activate_knowledge_panel_nova_unknown')).toBe('1');
		expect(result).toEqual(panels);
	});

	it('maps packager codes to emb_codes', async () => {
		const { url } = await call('packager-codes', 'de-ni-33333-eg');
		expect(url.pathname).toBe('/api/v3/tag/emb_codes/de-ni-33333-eg');
	});

	it('returns no panels when the tag has none', async () => {
		const fetch = vi.fn(async () => Response.json({ tag: { tagid: 'en:4' } }));
		expect(await getTagKnowledgePanels(fetch, 'nova-groups', '4', 'en')).toEqual({});
	});
});
