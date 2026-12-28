import { describe, expect, it, vi } from 'vitest';
import type { KnowledgePanels } from '#lib/api/knowledgepanels.js';
import { getAddAction } from './addAction.js';

vi.mock('$app/state', () => ({
	page: { url: new URL('https://example.com/fr-fr/products/123') }
}));

const panels = {
	ingredients: {
		elements: [
			{ element_type: 'text', text_element: { html: '' } },
			{
				element_type: 'action',
				action_element: { html: '', actions: ['add_ingredients_image', 'add_ingredients_text'] }
			}
		]
	},
	ingredients_analysis_details: {
		elements: [{ element_type: 'text', text_element: { html: '' } }]
	}
} as unknown as KnowledgePanels;

describe('getAddAction', () => {
	it('links to the edit section in the active location, skipping photo actions', () => {
		const result = getAddAction({ status: 'unknown', panel_id: 'ingredients' }, panels, '123');
		expect(result?.action).toBe('add_ingredients_text');
		expect(result?.href).toBe('/fr-fr/products/123/edit#ingredients');
	});

	it.each([
		['a known attribute', { status: 'known', panel_id: 'ingredients' }],
		['a panel without actions', { status: 'unknown', panel_id: 'ingredients_analysis_details' }],
		['a panel the product does not have', { status: 'unknown', panel_id: 'nova' }],
		['no panel', { status: 'unknown' }]
	])('offers nothing for %s', (_, attribute) => {
		expect(getAddAction(attribute, panels, '123')).toBeUndefined();
	});
});
