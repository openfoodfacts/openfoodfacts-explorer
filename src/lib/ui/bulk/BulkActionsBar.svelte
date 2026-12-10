<!--
@component
Toolbar for bulk actions on a product list: selection count, select or unselect the
products of this page, clear the selection, and open the bulk actions.
Only render it when `canUseBulkActions` is true.
-->
<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import { bulkSelection, type BulkSelectionItem } from '#lib/stores/bulkSelectionStore.js';
	import BulkAddCategoriesDialog from './BulkAddCategoriesDialog.svelte';

	import IconMdiCheckboxMultipleMarked from '@iconify-svelte/mdi/checkbox-multiple-marked';
	import IconMdiCheckboxMultipleBlankOutline from '@iconify-svelte/mdi/checkbox-multiple-blank-outline';
	import IconMdiClose from '@iconify-svelte/mdi/close';
	import IconMdiTagPlus from '@iconify-svelte/mdi/tag-plus';

	type Props = {
		/** The products shown on the current page. */
		products: BulkSelectionItem[];
	};
	let { products }: Props = $props();

	let addCategoriesDialog: BulkAddCategoriesDialog | null = $state(null);

	const selectedCodes = $derived(new Set($bulkSelection.map((item) => item.code)));
	const allPageSelected = $derived(
		products.length > 0 && products.every((product) => selectedCodes.has(product.code))
	);
	const count = $derived($bulkSelection.length);
</script>

<div
	class="flex flex-wrap items-center gap-2 rounded-box border border-base-300 bg-base-200 px-3 py-2"
	role="toolbar"
	aria-label={$_('bulk.toolbar_label', { default: 'Bulk actions' })}
>
	<span class="me-auto text-sm font-semibold" aria-live="polite">
		{$_('bulk.selected_count', {
			values: { count },
			default:
				'{count, plural, =0 {No product selected} one {# product selected} other {# products selected}}'
		})}
	</span>

	{#if allPageSelected}
		<button
			type="button"
			class="btn gap-2 btn-soft btn-sm"
			onclick={() => bulkSelection.remove(products.map((product) => product.code))}
		>
			<IconMdiCheckboxMultipleBlankOutline class="h-4 w-4" aria-hidden="true" />
			{$_('bulk.unselect_page', { default: 'Unselect this page' })}
		</button>
	{:else}
		<button
			type="button"
			class="btn gap-2 btn-soft btn-sm"
			onclick={() => bulkSelection.add(products)}
			disabled={products.length === 0}
		>
			<IconMdiCheckboxMultipleMarked class="h-4 w-4" aria-hidden="true" />
			{$_('bulk.select_page', { default: 'Select this page' })}
		</button>
	{/if}

	<button
		type="button"
		class="btn gap-2 btn-ghost btn-sm"
		onclick={() => bulkSelection.clear()}
		disabled={count === 0}
	>
		<IconMdiClose class="h-4 w-4" aria-hidden="true" />
		{$_('bulk.clear', { default: 'Clear selection' })}
	</button>

	<button
		type="button"
		class="btn gap-2 btn-secondary btn-sm"
		onclick={() => addCategoriesDialog?.open()}
		disabled={count === 0}
	>
		<IconMdiTagPlus class="h-4 w-4" aria-hidden="true" />
		{$_('bulk.add_categories', { default: 'Add categories' })}
	</button>
</div>

<BulkAddCategoriesDialog bind:this={addCategoriesDialog} />
