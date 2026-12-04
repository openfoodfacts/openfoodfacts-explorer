<script lang="ts">
	import type { KnowledgeTableElement } from '#lib/api.js';
	import type { KnowledgePanelTableRow } from '#lib/types/sdk-overrides.js';
	import { _ } from '#lib/i18n/index.js';
	import { resolve } from '#lib/paths.js';
	import { page } from '$app/state';
	import Table from './Table.svelte';
	import { getRevisionFromUrl } from './revision-link';

	let { element }: { element: KnowledgeTableElement } = $props();

	// Open revision links in Explorer instead of Product Opener
	function toExplorerUrl(url: string | undefined) {
		if (url == null) {
			return url;
		}
		const revision = getRevisionFromUrl(url);
		if (revision == null) {
			return url;
		}
		const productPath = resolve('/products/[barcode]', { barcode: revision.code });
		return `${page.url.origin}${productPath}?rev=${revision.rev}`;
	}

	let rows = $derived.by(() => {
		const panelRows = element.table_element.rows as KnowledgePanelTableRow[];
		const newRows: KnowledgePanelTableRow[] = [];
		for (const row of panelRows) {
			const newValues = [];
			for (const cell of row.values) {
				newValues.push({ ...cell, url: toExplorerUrl(cell.url) });
			}
			newRows.push({ ...row, values: newValues });
		}
		return newRows;
	});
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
