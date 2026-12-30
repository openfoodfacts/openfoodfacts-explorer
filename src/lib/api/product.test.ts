import { describe, expect, it, vi } from 'vitest';
import {
	addHistoryPanel,
	getBulkProductAttributes,
	getBulkProductCards,
	getProductHistoryPanels,
	updateObsoleteStatusV3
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

describe('updateObsoleteStatusV3', () => {
	const jsonResponse = (body: unknown, status = 200) =>
		vi.fn(
			async () =>
				new Response(JSON.stringify(body), {
					status,
					headers: { 'content-type': 'application/json' }
				})
		);

	it('sends a PATCH request and returns data on success', async () => {
		const payload = { status: 'success', product: { obsolete: 'on' } };
		const fetch = jsonResponse(payload);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			'on'
		);

		expect(result).toEqual({ data: payload });
		const input = (fetch.mock.calls[0] as unknown[])[0];
		expect(input).toBeInstanceOf(Request);
		const req = input as Request;
		expect(req.method).toBe('PATCH');
		expect(new URL(req.url).pathname).toBe('/api/v3/product/3017620422003');
		const body = await req.json();
		expect(body).toMatchObject({
			fields: 'obsolete',
			product: { obsolete: 'on' }
		});
		expect(typeof body.lc).toBe('string');
	});

	it('succeeds when success_with_warnings only contains unrelated warnings', async () => {
		const payload = {
			status: 'success_with_warnings',
			errors: [],
			product: { obsolete: 'on' },
			warnings: [
				{
					field: { id: 'ingredients_text', value: '' },
					impact: { id: 'warning', lc_name: 'Warning', name: 'Warning' },
					message: { id: 'some_other_warning', lc_name: 'Other warning', name: 'Other warning' }
				}
			]
		};
		const fetch = jsonResponse(payload);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			'on'
		);

		expect(result).toEqual({ data: payload });
	});

	it('returns an error when HTTP 200 reports obsolete as unrecognized_field', async () => {
		// Shape matches openfoodfacts-server tests/integration/expected_test_results/api_v3_product_write/patch-unrecognized-field.json
		const payload = {
			errors: [],
			product: {},
			status: 'success_with_warnings',
			warnings: [
				{
					field: { id: 'obsolete', value: 'on' },
					impact: { id: 'warning', lc_name: 'Warning', name: 'Warning' },
					message: {
						id: 'unrecognized_field',
						lc_name: 'Unrecognized field',
						name: 'Unrecognized field'
					}
				}
			]
		};
		const fetch = jsonResponse(payload);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			'on'
		);

		expect(result.data).toBeUndefined();
		expect(result.error).toContain('obsolete field is not supported by the API');
	});

	it('detects unrecognized_field for obsolete even when preceded by another warning', async () => {
		const payload = {
			errors: [],
			product: {},
			status: 'success_with_warnings',
			warnings: [
				{
					field: { id: 'other_field', value: 'x' },
					impact: { id: 'warning', name: 'Warning' },
					message: { id: 'some_other_warning', name: 'Other' }
				},
				{
					field: { id: 'obsolete', value: '' },
					impact: { id: 'warning', name: 'Warning' },
					message: { id: 'unrecognized_field', name: 'Unrecognized field' }
				}
			]
		};
		const fetch = jsonResponse(payload);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			''
		);

		expect(result.data).toBeUndefined();
		expect(result.error).toContain('obsolete field is not supported by the API');
	});

	it('returns an error on HTTP 200 with failure status', async () => {
		const payload = {
			status: 'failure',
			errors: [
				{
					field: { id: 'product' },
					impact: { id: 'failure', name: 'Failure' },
					message: { id: 'edit_against_edit_rules', name: 'Edit against edit rules' }
				}
			]
		};
		const fetch = jsonResponse(payload);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			'on'
		);

		expect(result.data).toBeUndefined();
		expect(result.error).toContain('Failed to update obsolete status');
	});

	it('returns an error on HTTP 200 success_with_errors targeting obsolete', async () => {
		const payload = {
			status: 'success_with_errors',
			errors: [
				{
					field: { id: 'obsolete', value: 'on' },
					impact: { id: 'field_ignored', name: 'Field ignored' },
					message: { id: 'invalid_field', name: 'Invalid field' }
				}
			]
		};
		const fetch = jsonResponse(payload);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			'on'
		);

		expect(result.data).toBeUndefined();
		expect(result.error).toContain('invalid_field');
	});

	it('succeeds on HTTP 200 success_with_errors when errors are unrelated to obsolete', async () => {
		const payload = {
			status: 'success_with_errors',
			product: { obsolete: 'on' },
			errors: [
				{
					field: { id: 'nutriment.sugars', value: '40' },
					impact: { id: 'nutrients_not_updated', name: 'Nutrients not updated' },
					message: { id: 'sugars_higher_than_carbohydrates', name: 'Sugars higher than carbs' }
				}
			]
		};
		const fetch = jsonResponse(payload);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			'on'
		);

		expect(result).toEqual({ data: payload });
	});

	it('returns an error on HTTP error responses', async () => {
		const fetch = jsonResponse(
			{ status: 'failure', errors: [{ message: { id: 'forbidden' } }] },
			403
		);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			'on'
		);

		expect(result.data).toBeUndefined();
		expect(result.error).toContain('Failed to update obsolete status');
	});

	it.each([
		['null body', null],
		['empty object', {}],
		['unexpected status', { status: 'unknown_status' }],
		['malformed warnings', { status: 'success_with_warnings', warnings: 'not-an-array' }],
		['malformed errors', { status: 'success_with_errors', errors: { id: 'bad' } }]
	])('returns an error on unexpected response: %s', async (_label, body) => {
		const fetch = jsonResponse(body);

		const result = await updateObsoleteStatusV3(
			fetch as unknown as typeof window.fetch,
			'3017620422003',
			'on'
		);

		expect(result.data).toBeUndefined();
		expect(result.error).toContain('Failed to update obsolete status');
	});
});
