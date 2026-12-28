import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { bulkSelection } from './bulkSelectionStore';

describe('bulkSelection', () => {
	beforeEach(() => bulkSelection.clear());

	it('toggles a product in and out of the selection', () => {
		bulkSelection.toggle({ code: '1', name: 'Tea' });
		expect(get(bulkSelection)).toEqual([{ code: '1', name: 'Tea' }]);

		bulkSelection.toggle({ code: '1', name: 'Tea' });
		expect(get(bulkSelection)).toEqual([]);
	});

	it('adds a page of products once each, keeping the selection order', () => {
		bulkSelection.toggle({ code: '2' });
		bulkSelection.add([{ code: '1' }, { code: '2' }, { code: '3' }, { code: '1' }]);

		expect(get(bulkSelection).map((item) => item.code)).toEqual(['2', '1', '3']);
	});

	it('removes products by barcode', () => {
		bulkSelection.add([{ code: '1' }, { code: '2' }, { code: '3' }]);
		bulkSelection.remove(['1', '3', 'unknown']);

		expect(get(bulkSelection).map((item) => item.code)).toEqual(['2']);
	});

	it('clears the selection', () => {
		bulkSelection.add([{ code: '1' }, { code: '2' }]);
		bulkSelection.clear();

		expect(get(bulkSelection)).toEqual([]);
	});
});
