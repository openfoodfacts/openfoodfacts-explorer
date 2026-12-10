import { writable } from 'svelte/store';

/** A product picked for a bulk action. The name is kept for the preview. */
export type BulkSelectionItem = {
	code: string;
	name?: string;
};

/**
 * Products selected for bulk actions, in the order they were picked.
 *
 * The selection lives in memory only (unlike `compareStore`): a reload starts
 * with nothing selected, so a forgotten selection cannot be edited by mistake later.
 * It is kept while moving between result pages, so moderators can pick from several pages.
 */
function createBulkSelectionStore() {
	const items = writable<BulkSelectionItem[]>([]);

	function add(newItems: readonly BulkSelectionItem[]) {
		items.update((current) => {
			const codes = new Set(current.map((item) => item.code));
			const added = newItems.filter((item) => {
				if (codes.has(item.code)) return false;
				codes.add(item.code);
				return true;
			});
			return added.length === 0 ? current : [...current, ...added];
		});
	}

	function remove(codes: readonly string[]) {
		const toRemove = new Set(codes);
		items.update((current) => {
			const kept = current.filter((item) => !toRemove.has(item.code));
			return kept.length === current.length ? current : kept;
		});
	}

	return {
		subscribe: items.subscribe,
		/** Add products that are not selected yet. */
		add,
		/** Remove products by barcode. */
		remove,
		/** Select the product if it is not selected, otherwise unselect it. */
		toggle(item: BulkSelectionItem) {
			items.update((current) =>
				current.some((selected) => selected.code === item.code)
					? current.filter((selected) => selected.code !== item.code)
					: [...current, item]
			);
		},
		clear() {
			items.set([]);
		}
	};
}

export const bulkSelection = createBulkSelectionStore();

/** The product whose ingredients are shown to help decide whether it belongs in the selection. */
export const ingredientsPeek = writable<BulkSelectionItem | null>(null);
