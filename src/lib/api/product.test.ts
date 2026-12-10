import { describe, expect, it, vi } from 'vitest';
import {
	addCategoriesV3,
	addHistoryPanel,
	getBulkProductAttributes,
	getBulkProductCards,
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

describe('addCategoriesV3', () => {
	const requestOf = async (fetch: ReturnType<typeof vi.fn>) => {
		const [input, init] = fetch.mock.calls[0] as [RequestInfo | URL, RequestInit | undefined];
		const request = input instanceof Request ? input : new Request(String(input), init);
		return { request, body: await request.clone().json() };
	};

	it('sends only categories_tags_add, so no other field is replaced', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 'success' }));

		const result = await addCategoriesV3(
			fetch,
			'3017620422003',
			['en:spreads', 'Hazelnut spreads'],
			'en',
			'[Explorer bulk] test'
		);

		expect(result).toEqual({});
		const { request, body } = await requestOf(fetch);
		expect(request.method).toBe('PATCH');
		expect(new URL(request.url).pathname).toBe('/api/v3/product/3017620422003');
		expect(body).toEqual({
			lc: 'en',
			tags_lc: 'en',
			fields: 'none',
			comment: '[Explorer bulk] test',
			product: { categories_tags_add: ['en:spreads', 'Hazelnut spreads'] }
		});
	});

	it('reports a failure when the server ignored the field', async () => {
		const fetch = vi.fn(async () =>
			Response.json({
				status: 'success_with_errors',
				errors: [{ message: { id: 'invalid_field' } }]
			})
		);

		const result = await addCategoriesV3(fetch, '1', ['en:teas'], 'en', 'test');

		expect(result.error).toContain('success_with_errors');
		expect(result.error).toContain('invalid_field');
	});

	it('reports an HTTP error', async () => {
		const fetch = vi.fn(async () => Response.json({ status: 'failure' }, { status: 403 }));

		const result = await addCategoriesV3(fetch, '1', ['en:teas'], 'en', 'test');

		expect(result.error).toBeDefined();
	});

	it('sends nothing when there is no category', async () => {
		const fetch = vi.fn();

		const result = await addCategoriesV3(fetch, '1', [], 'en', 'test');

		expect(result.error).toBeDefined();
		expect(fetch).not.toHaveBeenCalled();
	});
});
