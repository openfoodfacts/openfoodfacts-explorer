import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
	addHistoryPanel,
	addOrEditProductV2,
	deleteImages,
	getBulkProductAttributes,
	getBulkProductCards,
	getProductHistoryPanels,
	moveImages,
	updateBarcode
} from './product';
import { clearAuthTokens, saveAuthTokens } from '#lib/stores/auth.js';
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

describe('an edit that the API answers with 200', () => {
	beforeEach(() => {
		const claims = { exp: Math.floor(Date.now() / 1000) + 3600 };
		const access_token = `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;
		vi.stubGlobal('window', { location: { href: 'https://explorer.example.org/' } });
		saveAuthTokens({
			access_token,
			refresh_token: 'refresh',
			expires_in: 3600,
			refresh_expires_in: 3600,
			token_type: 'Bearer'
		});
	});
	afterEach(() => {
		clearAuthTokens();
		vi.unstubAllGlobals();
	});

	type Send = (fetch: typeof window.fetch) => Promise<unknown>;
	const PRODUCT_WRITES: [string, Send][] = [
		['addOrEditProductV2', (fetch) => addOrEditProductV2(fetch, { code: '1' } as never)],
		['updateBarcode', async (fetch) => (await updateBarcode(fetch, '1', '2')).data]
	];
	const IMAGE_WRITES: [string, Send][] = [
		['moveImages', async (fetch) => (await moveImages(fetch, '1', '3', '2')).data],
		['deleteImages', async (fetch) => (await deleteImages(fetch, '1', '3')).data]
	];
	const PRODUCT_SAVED = { status: 1, status_verbose: 'fields saved' };
	const IMAGES_MOVED = { status: 'ok', images: [] };

	// The first answer of each list is the success of the other endpoint
	const REFUSED_PRODUCT = [
		IMAGES_MOVED,
		{ status: 0, status_verbose: 'error_new_code_already_exists' },
		{ status: 2 },
		{ status: '1' },
		{ status: true }
	];
	const REFUSED_IMAGES = [
		PRODUCT_SAVED,
		{ status: 'status not ok', error: 'error - product does not exist: 1' },
		{ status: 'unknown' },
		{ status: true },
		{ status: ['ok'] }
	];
	const UNUSABLE = ['{}', 'null', '[]', '{"status":null}', '{"status":', '<html></html>', ''];

	const answer = (body: string) => vi.fn<typeof window.fetch>(async () => new Response(body));

	it.each([
		...PRODUCT_WRITES.map(([name, send]) => [name, send, PRODUCT_SAVED] as const),
		...IMAGE_WRITES.map(([name, send]) => [name, send, IMAGES_MOVED] as const)
	])('%s succeeds when its endpoint says so', async (_, send, accepted) => {
		const fetch = answer(JSON.stringify(accepted));

		expect(await send(fetch)).toBe(true);
		expect(fetch).toHaveBeenCalledOnce();
	});

	const refusals = (writes: [string, Send][], refused: object[]) =>
		writes.flatMap(([name, send]) =>
			[...refused.map((body) => JSON.stringify(body)), ...UNUSABLE].map(
				(body) => [name, body, send] as const
			)
		);

	it.each([
		...refusals(PRODUCT_WRITES, REFUSED_PRODUCT),
		...refusals(IMAGE_WRITES, REFUSED_IMAGES)
	])('%s fails when the body is %j', async (_, body, send) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		onTestFinished(() => void vi.restoreAllMocks());
		const fetch = answer(body);

		expect(await send(fetch)).toBeFalsy();
		expect(fetch).toHaveBeenCalledOnce();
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
