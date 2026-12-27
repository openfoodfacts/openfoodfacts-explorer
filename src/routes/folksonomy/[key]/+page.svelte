<script lang="ts">
	import { resolve } from '#lib/paths.js';
	import { page } from '$app/state';
	import Metadata from '#lib/Metadata.svelte';
	import { _ } from '#lib/i18n/index.js';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	function productNameOrBarcode(
		product: { product_name?: string } | null,
		tag: { product: string }
	) {
		console.debug('Product:', product);
		console.debug('Tag:', tag);
		return product?.product_name ?? tag.product;
	}
</script>

<Metadata
	title={$_('folksonomy.tag_page.title', {
		values: { key: page.params.key },
		default: 'Folksonomy tag: {key}'
	})}
	description={$_('folksonomy.tag_page.description', {
		values: { key: page.params.key },
		default: 'Products tagged with the {key} Folksonomy property.'
	})}
/>

<h2 class="text-2xl font-bold">
	{$_('folksonomy.tag_page.heading', { default: 'Folksonomy tag:' })}
	<span class="ml-4 rounded-lg bg-accent p-2 font-mono text-xl text-accent-content">
		{page.params.key}
	</span>
</h2>

<table class="table table-zebra table-sm">
	<thead>
		<tr>
			<th>{$_('folksonomy.tag_page.table.product', { default: 'Product' })}</th>
			<th>{$_('folksonomy.tag_page.table.barcode', { default: 'Barcode' })}</th>
			<th>{$_('folksonomy.tag_page.table.value', { default: 'Value' })}</th>
		</tr>
	</thead>
	<tbody>
		{#each data.tags as tag, i (i)}
			<tr>
				<td>
					<a class="link" href={resolve('/products/[barcode]', { barcode: tag.product })}>
						{productNameOrBarcode(data.products[i], tag)}
					</a>
				</td>
				<td>
					{tag.product}
				</td>
				<td>
					<input type="text" class="input" readonly value={tag.v} />
				</td>
			</tr>
		{/each}
	</tbody>
</table>
