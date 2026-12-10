import { describe, expect, it, vi } from 'vitest';
import {
	addHistoryPanel,
	addPackagingV2,
	addTagsV3,
	addToTagField,
	getBulkProductAttributes,
	getBulkProductCards,
	getIngredientsText,
	getProductHistoryPanels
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

const requestOf = async (fetch: ReturnType<typeof vi.fn>, call = 0) => {
	const [input, init] = fetch.mock.calls[call] as [RequestInfo | URL, RequestInit | undefined];
	return input instanceof Request ? input : new Request(String(input), init);
};

describe('addTagsV3', () => {
	it('sends only categories_tags_add, so no other field is replaced', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 'success' }));

		const result = await addTagsV3(
			fetch,
			'3017620422003',
			'categories',
			['en:spreads', 'Hazelnut spreads'],
			'en',
			'[Explorer bulk] test'
		);

		expect(result).toEqual({});
		const request = await requestOf(fetch);
		expect(request.method).toBe('PATCH');
		expect(new URL(request.url).pathname).toBe('/api/v3/product/3017620422003');
		expect(await request.json()).toEqual({
			lc: 'en',
			tags_lc: 'en',
			fields: 'none',
			comment: '[Explorer bulk] test',
			product: { categories_tags_add: ['en:spreads', 'Hazelnut spreads'] }
		});
	});

	it.each(['labels', 'brands', 'stores', 'countries', 'manufacturing_places'] as const)(
		'adds to %s with <field>_tags_add',
		async (field) => {
			const fetch = vi.fn(async () => Response.json({ status: 'success' }));

			await addTagsV3(fetch, '1', field, ['x'], 'fr', 'test');

			const body = await (await requestOf(fetch)).json();
			expect(body.product).toEqual({ [`${field}_tags_add`]: ['x'] });
		}
	);

	it('reports a failure when the server ignored the field', async () => {
		const fetch = vi.fn(async () =>
			Response.json({
				status: 'success_with_errors',
				errors: [{ message: { id: 'invalid_field' } }]
			})
		);

		const result = await addTagsV3(fetch, '1', 'categories', ['en:teas'], 'en', 'test');

		expect(result.error).toContain('success_with_errors');
		expect(result.error).toContain('invalid_field');
	});

	it('reports an HTTP error', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 'failure' }, { status: 403 }));

		const result = await addTagsV3(fetch, '1', 'categories', ['en:teas'], 'en', 'test');

		expect(result.error).toBeDefined();
	});

	it('sends nothing when there is no value', async () => {
		const fetch = vi.fn();

		const result = await addTagsV3(fetch, '1', 'categories', [], 'en', 'test');

		expect(result.error).toBeDefined();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('addPackagingV2', () => {
	it('posts only the barcode, language, comment and add_packaging', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 1, status_verbose: 'fields saved' }));

		const result = await addPackagingV2(fetch, '1', ['Glass bottle', 'en:cap'], 'en', 'test');

		expect(result).toEqual({});
		const request = await requestOf(fetch);
		expect(request.method).toBe('POST');
		expect(new URL(request.url).pathname).toBe('/cgi/product_jqm2.pl');
		const form = await request.formData();
		expect(Object.fromEntries(form.entries())).toEqual({
			code: '1',
			lc: 'en',
			comment: 'test',
			add_packaging: 'Glass bottle, en:cap'
		});
	});

	it('reports a failure when the product was not saved', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 0, status_verbose: 'no code' }));

		const result = await addPackagingV2(fetch, '1', ['Glass'], 'en', 'test');

		expect(result.error).toContain('no code');
	});

	it('sends nothing when there is no value', async () => {
		const fetch = vi.fn();

		expect((await addPackagingV2(fetch, '1', [], 'en', 'test')).error).toBeDefined();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('addToTagField', () => {
	it('uses the v2 add_packaging for packaging', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 1 }));

		await addToTagField(fetch, '1', 'packaging', ['Glass'], 'en', 'test');

		expect(new URL((await requestOf(fetch)).url).pathname).toBe('/cgi/product_jqm2.pl');
	});

	it('uses the v3 PATCH for the other fields', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 'success' }));

		await addToTagField(fetch, '1', 'labels', ['en:organic'], 'en', 'test');

		const request = await requestOf(fetch);
		expect(request.method).toBe('PATCH');
		expect((await request.json()).product).toEqual({ labels_tags_add: ['en:organic'] });
	});
});

describe('getIngredientsText', () => {
	it('prefers the ingredients in the requested language', async () => {
		const fetch = vi.fn(async () =>
			Response.json({
				status: 'success',
				product: { ingredients_text: 'Wasser', ingredients_text_fr: 'Eau' }
			})
		);

		expect(await getIngredientsText(fetch, '1', 'fr')).toEqual({ text: 'Eau' });
		const url = new URL((await requestOf(fetch)).url);
		expect(url.searchParams.get('fields')).toBe('ingredients_text,ingredients_text_fr');
	});

	it('falls back to the main language', async () => {
		const fetch = vi.fn(async () =>
			Response.json({
				status: 'success',
				product: { ingredients_text: 'Water', ingredients_text_fr: '' }
			})
		);

		expect(await getIngredientsText(fetch, '1', 'fr')).toEqual({ text: 'Water' });
	});

	it('returns no text when the product has none', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 'success', product: {} }));

		expect(await getIngredientsText(fetch, '1', 'en')).toEqual({ text: undefined });
	});

	it('reports a missing product', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 'failure' }, { status: 404 }));

		expect((await getIngredientsText(fetch, '1', 'en')).error).toBeDefined();
	});
});
