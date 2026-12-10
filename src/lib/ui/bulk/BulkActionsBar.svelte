<!--
@component
Toolbar for bulk actions on a product list: selection count, select or unselect the
products of this page, clear the selection, copy the selected barcodes, and open the bulk edit.
Only render it when `canUseBulkActions` is true.
-->
<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import { bulkSelection, type BulkSelectionItem } from '#lib/stores/bulkSelectionStore.js';
	import { formatBarcodesForCopy } from '#lib/bulkActions.js';
	import BulkEditDialog from './BulkEditDialog.svelte';
	import BulkIngredientsDialog from './BulkIngredientsDialog.svelte';

	import IconMdiCheckboxMultipleMarked from '@iconify-svelte/mdi/checkbox-multiple-marked';
	import IconMdiCheckboxMultipleBlankOutline from '@iconify-svelte/mdi/checkbox-multiple-blank-outline';
	import IconMdiClose from '@iconify-svelte/mdi/close';
	import IconMdiContentCopy from '@iconify-svelte/mdi/content-copy';
	import IconMdiPencilPlus from '@iconify-svelte/mdi/pencil-plus';

	type Props = {
		/** The products shown on the current page. */
		products: BulkSelectionItem[];
	};
	let { products }: Props = $props();

	let editDialog: BulkEditDialog | null = $state(null);
	let copyStatus = $state<'idle' | 'copied' | 'failed'>('idle');
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	const selectedCodes = $derived(new Set($bulkSelection.map((item) => item.code)));
	const allPageSelected = $derived(
		products.length > 0 && products.every((product) => selectedCodes.has(product.code))
	);
	const count = $derived($bulkSelection.length);

	/** Copy the selected barcodes, one per line, like the extension's "Copy" button. */
	async function copyBarcodes() {
		clearTimeout(copyTimer);
		try {
			await navigator.clipboard.writeText(
				formatBarcodesForCopy($bulkSelection.map((item) => item.code))
			);
			copyStatus = 'copied';
		} catch {
			copyStatus = 'failed';
		}
		copyTimer = setTimeout(() => (copyStatus = 'idle'), 2000);
	}

	$effect(() => () => clearTimeout(copyTimer));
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
		class="btn gap-2 btn-ghost btn-sm"
		onclick={copyBarcodes}
		disabled={count === 0}
	>
		<IconMdiContentCopy class="h-4 w-4" aria-hidden="true" />
		{copyStatus === 'copied'
			? $_('bulk.copied', { default: 'Copied' })
			: copyStatus === 'failed'
				? $_('bulk.copy_failed', { default: 'Copy failed' })
				: $_('bulk.copy_barcodes', { default: 'Copy barcodes' })}
	</button>

	<button
		type="button"
		class="btn gap-2 btn-secondary btn-sm"
		onclick={() => editDialog?.open()}
		disabled={count === 0}
	>
		<IconMdiPencilPlus class="h-4 w-4" aria-hidden="true" />
		{$_('bulk.edit', { default: 'Edit selected' })}
	</button>
</div>

<BulkEditDialog bind:this={editDialog} />
<BulkIngredientsDialog />
