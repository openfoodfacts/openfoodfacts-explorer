<!--
@component
A checkbox to pick a product for bulk actions.
It is positioned over the bottom-right corner of the product card, so the parent must be
`relative`; the grid layout is not changed.
-->
<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import { bulkSelection } from '#lib/stores/bulkSelectionStore.js';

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
</script>

<label
	class="absolute right-2 bottom-2 z-20 flex cursor-pointer items-center rounded-field bg-base-100/90 p-1.5 shadow"
	title={label}
>
	<input
		type="checkbox"
		class="checkbox checkbox-sm checkbox-primary"
		aria-label={label}
		{checked}
		onchange={() => bulkSelection.toggle({ code, name })}
	/>
</label>
