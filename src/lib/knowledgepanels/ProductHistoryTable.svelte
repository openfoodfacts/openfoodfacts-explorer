<script lang="ts">
	import type { KnowledgeTableElement } from '#lib/api.js';
	import type { KnowledgePanelTableRow } from '#lib/types/sdk-overrides.js';
	import { _ } from '#lib/i18n/index.js';
	import { resolve } from '#lib/paths.js';
	import { page } from '$app/state';
	import Table from './Table.svelte';
	import { getRevisionFromUrl } from './revision-link';

	let { element }: { element: KnowledgeTableElement } = $props();

	// Revision links open this product page in Explorer instead of Product Opener
	let productPath = $derived(
		resolve('/products/[barcode]', { barcode: page.params.barcode ?? '' })
	);

	let rows = $derived(
		(element.table_element.rows as KnowledgePanelTableRow[]).map((row) => ({
			...row,
			values: row.values.map((cell: KnowledgePanelTableRow['values'][number]) => {
				const revision = cell.url ? getRevisionFromUrl(cell.url) : null;
				if (revision == null) {
					return cell;
				}
				const params = new URLSearchParams({ rev: revision.rev });
				return { ...cell, url: `${page.url.origin}${productPath}?${params}` };
			})
		}))
	);
	let contributorOrComment = $state('');
	let matchingRows = $derived.by(() => {
		const query = contributorOrComment.toLowerCase();
		if (!query) return rows;
		return rows.filter((row) =>
			row.values.some((cell) => cell.text?.toLowerCase().includes(query))
		);
	});
	let label = $derived(
		$_('product.knowledge_panels.history_filter', { default: 'Filter by contributor or comment' })
	);
</script>

<input
	type="search"
	class="input-bordered input mb-2 w-full"
	bind:value={contributorOrComment}
	placeholder={label}
	aria-label={label}
/>

<Table element={{ ...element, table_element: { ...element.table_element, rows: matchingRows } }} />
