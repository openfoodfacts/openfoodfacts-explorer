<!--
@component
Shows the ingredients list of the product in `ingredientsPeek`, so a moderator can check
whether a product belongs in the selection before a bulk edit. Render it once per page.
-->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import { _ } from '#lib/i18n/index.js';
	import { getIngredientsText } from '#lib/api/product.js';
	import { getLanguageCode, preferences } from '#lib/settings.js';
	import { bulkSelection, ingredientsPeek } from '#lib/stores/bulkSelectionStore.js';

	let dialogEl: HTMLDialogElement | null = $state(null);
	let loading = $state(false);
	let text = $state<string | undefined>(undefined);
	let error = $state<string | undefined>(undefined);

	const product = $derived($ingredientsPeek);
	const selected = $derived(
		product != null && $bulkSelection.some((item) => item.code === product.code)
	);

	$effect(() => {
		if (product == null) return;
		dialogEl?.showModal();

		let cancelled = false;
		loading = true;
		text = undefined;
		error = undefined;
		getIngredientsText(fetch, product.code, getLanguageCode($preferences.locale))
			.then((result) => {
				if (cancelled) return;
				text = result.text;
				error = result.error;
			})
			.catch((reason: unknown) => {
				if (cancelled) return;
				error = reason instanceof Error ? reason.message : String(reason);
			})
			.finally(() => {
				if (!cancelled) loading = false;
			});
		return () => {
			cancelled = true;
		};
	});

	// Leaving the page without closing the dialog does not fire `close`:
	// forget the product, or the next product list would open its preview again.
	onDestroy(() => ingredientsPeek.set(null));
</script>

<dialog
	bind:this={dialogEl}
	class="modal modal-bottom sm:modal-middle"
	aria-labelledby="bulk-ingredients-title"
	onclose={() => ingredientsPeek.set(null)}
>
	<div class="modal-box flex flex-col gap-3">
		<h3 id="bulk-ingredients-title" class="text-lg font-bold">
			{$_('bulk.ingredients_title', { default: 'Ingredients' })}
		</h3>
		{#if product}
			<p class="text-sm text-base-content/75">
				<span class="font-mono">{product.code}</span>{product.name ? ` · ${product.name}` : ''}
			</p>
		{/if}

		<div class="max-h-72 overflow-y-auto rounded-box bg-base-200 p-3 text-sm" aria-live="polite">
			{#if loading}
				<span class="loading loading-sm loading-spinner" aria-hidden="true"></span>
				<span class="sr-only">{$_('general.loading', { default: 'Loading…' })}</span>
			{:else if error}
				<p class="text-error">
					{$_('bulk.ingredients_error', { default: 'The ingredients could not be loaded.' })}
				</p>
				<p class="mt-1 font-mono text-xs text-base-content/70">{error}</p>
			{:else if text}
				<p class="whitespace-pre-line">{text}</p>
			{:else}
				<p class="text-base-content/70">
					{$_('bulk.ingredients_missing', { default: 'This product has no ingredients list.' })}
				</p>
			{/if}
		</div>

		<div class="modal-action">
			{#if product}
				<button
					type="button"
					class="btn btn-outline"
					onclick={() => product && bulkSelection.toggle(product)}
				>
					{selected
						? $_('bulk.unselect_product', { default: 'Unselect this product' })
						: $_('bulk.select_this_product', { default: 'Select this product' })}
				</button>
			{/if}
			<button type="button" class="btn btn-primary" onclick={() => dialogEl?.close()}>
				{$_('bulk.close', { default: 'Close' })}
			</button>
		</div>
	</div>
	<form method="dialog" class="modal-backdrop">
		<button>{$_('common.close', { default: 'Close' })}</button>
	</form>
</dialog>
