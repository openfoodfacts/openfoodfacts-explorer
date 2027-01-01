import { describe, expect, it, vi } from 'vitest';
import {
	addHistoryPanel,
	createSimpleImageSelection,
	getBulkProductAttributes,
	getBulkProductCards,
	getProductHistoryPanels,
	selectAndCropImagesV3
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

describe('photo selection', () => {
	const images = createSimpleImageSelection('front', 'en', 999);
	const reply = (body: object, status = 200) =>
		vi.fn(async () => Response.json(body, { status })) as unknown as typeof window.fetch;

	it('returns the data when the photo is selected', async () => {
		const body = { status: 'success', errors: [], warnings: [] };
		expect(await selectAndCropImagesV3(reply(body), '123', images)).toEqual({ data: body });
	});

	// Product Opener answers 200 when the image does not exist
	it('returns an error when the server ignores the selection', async () => {
		const fetch = reply({
			status: 'success_with_errors',
			errors: [
				{
					message: { id: 'image_not_found', lc_name: '' },
					field: { id: 'images.selected.front.en.imgid' },
					impact: { id: 'field_ignored', lc_name: 'Field ignored' }
				}
			]
		});
		expect(await selectAndCropImagesV3(fetch, '123', images)).toEqual({ error: 'image_not_found' });
	});

	it('gives a readable reason when the request is refused', async () => {
		const refused = {
			status: 'failure',
			errors: [{ message: { id: 'no_permission', lc_name: 'No permission' } }]
		};
		expect(await selectAndCropImagesV3(reply(refused, 403), '123', images)).toEqual({
			error: 'No permission'
		});
	});

	it('returns an error when a failed request has no body', async () => {
		const fetch = vi.fn(async () => new Response(null, { status: 502 }));
		expect(
			await selectAndCropImagesV3(fetch as unknown as typeof window.fetch, '123', images)
		).toEqual({ error: 'Unknown error' });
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

	it('adds the contribution card last', () => {
		const merged = addHistoryPanel(page, history);
		expect(ids(merged)).toEqual(['health_card', 'product_card', 'contribution_card']);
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
