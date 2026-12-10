<!--
@component
A checkbox to pick a product for bulk actions, and a button that shows the product's
ingredients (the OFFMassUpdate extension's "i" button), to help decide whether it belongs.
Both sit over the bottom-right corner of the product card, so the parent must be
`relative`; the grid layout is not changed.
-->
<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import { bulkSelection, ingredientsPeek } from '#lib/stores/bulkSelectionStore.js';

	import IconMdiInformationOutline from '@iconify-svelte/mdi/information-outline';

	type Props = {
		code: string;
		name?: string;
	};
	let { code, name }: Props = $props();

	const checked = $derived($bulkSelection.some((item) => item.code === code));
	const label = $derived(
		name
			? $_('bulk.select_product', {
					values: { productName: name, productCode: code },
					default: 'Select {productName} ({productCode}) for bulk actions'
				})
			: $_('bulk.select_product_no_name', {
					values: { productCode: code },
					default: 'Select product {productCode} for bulk actions'
				})
	);
	const ingredientsLabel = $derived(
		$_('bulk.show_ingredients', {
			values: { product: name ? `${name} (${code})` : code },
			default: 'Show the ingredients of {product}'
		})
	);
</script>

<div
	class="absolute right-2 bottom-2 z-20 flex items-center gap-1 rounded-field bg-base-100/90 p-1 shadow"
>
	<button
		type="button"
		class="btn btn-circle btn-ghost btn-xs"
		aria-label={ingredientsLabel}
		title={ingredientsLabel}
		onclick={() => ingredientsPeek.set({ code, name })}
	>
		<IconMdiInformationOutline class="h-4 w-4" aria-hidden="true" />
	</button>
	<label class="flex cursor-pointer items-center p-0.5" title={label}>
		<input
			type="checkbox"
			class="checkbox checkbox-sm checkbox-primary"
			aria-label={label}
			{checked}
			onchange={() => bulkSelection.toggle({ code, name })}
		/>
	</label>
</div>
