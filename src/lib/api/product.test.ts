import { get } from 'svelte/store';
import { describe, expect, it, vi } from 'vitest';
import { preferences } from '#lib/settings.js';
import {
	addHistoryPanel,
	getBulkProductAttributes,
	getBulkProductCards,
	getChangedPackagingTexts,
	getProductHistoryPanels,
	updatePackagingsV3
} from './product';
import type { KnowledgePanels } from './knowledgepanels';

const respond = (panels: object) =>
	vi.fn(
		async () =>
			new Response(JSON.stringify({ status: 'success', product: { knowledge_panels: panels } }))
	);

describe('getProductHistoryPanels', () => {
	it('requests only the contribution card with the history panel enabled', async () => {
		const fetch = respond({});
		await getProductHistoryPanels(fetch as unknown as typeof window.fetch, '123', 'en');
		const input = (fetch.mock.calls[0] as unknown[])[0];
		const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
		expect(url.searchParams.get('activate_knowledge_panel_product_history')).toBe('1');
		expect(url.searchParams.get('knowledge_panels_included')).toBe('contribution_card');
		expect(url.searchParams.get('fields')).toBe('knowledge_panels');
	});

	it('returns the whole contribution response when it has the history panel', async () => {
		const fetch = respond({
			root: {},
			contribution_card: { id: 1 },
			product_history: { id: 2 },
			data_quality_info: {}
		});
		const panels = await getProductHistoryPanels(
			fetch as unknown as typeof window.fetch,
			'123',
			'en'
		);
		expect(Object.keys(panels).sort()).toEqual([
			'contribution_card',
			'data_quality_info',
			'product_history',
			'root'
		]);
	});

	it('returns nothing without a history panel or on failure', async () => {
		const none = respond({ contribution_card: {} });
		expect(
			await getProductHistoryPanels(none as unknown as typeof window.fetch, '1', 'en')
		).toEqual({});
		const bad = vi.fn(async () => Promise.reject(new Error('down')));
		expect(await getProductHistoryPanels(bad as unknown as typeof window.fetch, '1', 'en')).toEqual(
			{}
		);
	});
});

describe('bulk product requests', () => {
	// Without page_size, the search API returns at most 20 products
	it('ask for as many products as there are codes', async () => {
		const fetch = vi.fn(async () => Response.json({ products: [] }));
		const codes = Array.from({ length: 46 }, (_, i) => String(i + 1));

		await getBulkProductCards(fetch, codes);
		await getBulkProductAttributes(fetch, codes);

		for (const call of fetch.mock.calls as unknown[][]) {
			const input = call[0];
			const url = new URL(input instanceof Request ? input.url : String(input));
			expect(url.searchParams.get('page_size')).toBe('46');
		}
		expect(fetch).toHaveBeenCalledTimes(2);
	});
});

describe('addHistoryPanel', () => {
	const ref = (panel_id: string) => ({ element_type: 'panel', panel_element: { panel_id } });
	const page = {
		root: { elements: [ref('health_card'), ref('product_card')] },
		health_card: {}
	} as unknown as KnowledgePanels;
	const history = {
		root: { elements: [ref('contribution_card')] },
		contribution_card: { id: 'with-history' },
		product_history: {}
	} as unknown as KnowledgePanels;
	const ids = (panels: KnowledgePanels) =>
		(panels.root?.elements as unknown as ReturnType<typeof ref>[]).map(
			(e) => e.panel_element.panel_id
		);

	it('inserts the contribution card before the product card', () => {
		const merged = addHistoryPanel(page, history);
		expect(ids(merged)).toEqual(['health_card', 'contribution_card', 'product_card']);
		expect(merged.product_history).toBeDefined();
	});

	it('lists the contribution card once when the page root already has it', () => {
		const withCard = {
			...page,
			root: { elements: [ref('health_card'), ref('contribution_card'), ref('product_card')] }
		} as unknown as KnowledgePanels;
		const merged = addHistoryPanel(withCard, history);
		expect(ids(merged)).toEqual(['health_card', 'contribution_card', 'product_card']);
		expect(merged.contribution_card).toEqual({ id: 'with-history' });
	});

	it('leaves the page panels unchanged without history', () => {
		expect(addHistoryPanel(page, {})).toBe(page);
	});
});

describe('getChangedPackagingTexts', () => {
	it('returns only changed language keys', () => {
		const initial = {
			languages_codes: { en: 1, fr: 1 },
			packaging_text_en: 'Plastic bottle',
			packaging_text_fr: 'Bouteille plastique'
		};
		const current = {
			languages_codes: { en: 1, fr: 1 },
			packaging_text_en: 'Plastic bottle',
			packaging_text_fr: 'Bouteille en verre'
		};

		expect(getChangedPackagingTexts(initial, current)).toEqual({
			fr: 'Bouteille en verre'
		});
	});

	it('includes cleared language tabs as empty strings', () => {
		const initial = {
			languages_codes: { en: 1, fr: 1 },
			packaging_text_en: 'Box',
			packaging_text_fr: 'Boîte'
		};
		const current = {
			languages_codes: { en: 1, fr: 1 },
			packaging_text_en: 'Box',
			packaging_text_fr: ''
		};

		expect(getChangedPackagingTexts(initial, current)).toEqual({ fr: '' });
	});

	it('clears packaging text when a language tab is deleted', () => {
		const initial = {
			languages_codes: { en: 1, fr: 1 },
			packaging_text_en: 'Box',
			packaging_text_fr: 'Boîte'
		};
		const current = {
			languages_codes: { en: 1 },
			packaging_text_en: 'Box'
		};

		expect(getChangedPackagingTexts(initial, current)).toEqual({ fr: '' });
	});

	it('handles null or undefined initialProduct', () => {
		const current = {
			languages_codes: { en: 1, fr: 0 },
			packaging_text_en: '',
			packaging_text_fr: 'Bouteille'
		};

		expect(getChangedPackagingTexts(undefined, current)).toEqual({ fr: 'Bouteille' });
		expect(getChangedPackagingTexts(null, current)).toEqual({ fr: 'Bouteille' });
	});
});

describe('updatePackagingsV3', () => {
	const mockPatchFetch = () =>
		vi.fn(
			async () =>
				new Response(JSON.stringify({ status: 'success' }), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				})
		);

	const getBody = async (fetchMock: ReturnType<typeof mockPatchFetch>) => {
		const call = fetchMock.mock.calls[0] as unknown[];
		const input = call[0];
		return input instanceof Request
			? await input.clone().json()
			: JSON.parse(String((call[1] as RequestInit | undefined)?.body ?? '{}'));
	};

	it('sends each packaging_text_<lang> key regardless of the UI locale', async () => {
		const previousPreferences = get(preferences);
		preferences.set({ ...previousPreferences, locale: 'en' });

		try {
			const fetch = mockPatchFetch();
			await updatePackagingsV3(fetch as unknown as typeof window.fetch, '5449000214911', [], 1, {
				fr: 'Bac de tri',
				de: 'Gelber Sack'
			});

			const body = await getBody(fetch);
			expect(body.lc).toBe('en');
			expect(body.product).toEqual({
				packagings: [],
				packagings_complete: 1,
				packaging_text_fr: 'Bac de tri',
				packaging_text_de: 'Gelber Sack'
			});
		} finally {
			preferences.set(previousPreferences);
		}
	});

	it('preserves empty string values so cleared language tabs are saved', async () => {
		const fetch = mockPatchFetch();
		await updatePackagingsV3(
			fetch as unknown as typeof window.fetch,
			'5449000214911',
			[],
			undefined,
			{ fr: '' }
		);

		const body = await getBody(fetch);
		expect(body.product).toEqual({
			packagings: [],
			packaging_text_fr: ''
		});
	});

	it('omits packaging_text_* keys when packagingTexts is undefined', async () => {
		const fetch = mockPatchFetch();
		await updatePackagingsV3(fetch as unknown as typeof window.fetch, '5449000214911', []);

		const body = await getBody(fetch);
		expect(body.product).toEqual({ packagings: [] });
	});
});
