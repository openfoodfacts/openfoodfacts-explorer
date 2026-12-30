<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '#lib/paths.js';

	import Card from '#lib/ui/Card.svelte';
	import Metadata from '#lib/Metadata.svelte';
	import { compareStore } from '#lib/stores/compareStore.js';
	import ComparisonDisplay from '#lib/ui/ComparisonDisplay.svelte';
	import { _ } from '#lib/i18n/index.js';
	import { shareContent } from '#lib/utils/webShare.js';

	import IconMdiShareVariant from '@iconify-svelte/mdi/share-variant';
	import IconMdiInformation from '@iconify-svelte/mdi/information';
	import { getToastCtx } from '#lib/stores/toasts.js';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { browser } from '$app/env';
	import type { Product } from '@openfoodfacts/openfoodfacts-nodejs';
	import { createProductsApi } from '#lib/api/product.js';

	type ComparisonMode = 'absolute' | 'relative-first' | 'relative-best';

	let comparisonMode = $state<ComparisonMode>('relative-first');
	let mounted = $state(false);

	onMount(() => {
		compareStore.migrate();
		mounted = true;
	});

	// Keep only barcodes between visits. Load the current products for this comparison.
	// Sorting the request key means moving a product does not fetch everything again.
	let requestKey = $derived(
		$compareStore
			.map(({ code }) => code)
			.sort()
			.join(',')
	);
	let loadedKey = $state('');
	let productsByCode = $state<Record<string, Product>>({});
	let retryCount = $state(0);
	let loading = $derived(requestKey !== loadedKey);
	let products = $derived(
		$compareStore
			.filter(({ code }) => Object.hasOwn(productsByCode, code))
			.map(({ code }) => productsByCode[code])
	);
	let failed = $derived($compareStore.filter(({ code }) => !Object.hasOwn(productsByCode, code)));

	$effect(() => {
		if (!mounted) return;
		const key = requestKey;
		// Changing retryCount re-runs this effect even if the selected barcodes stay the same.
		void retryCount;
		const controller = new AbortController();

		if (!key) {
			productsByCode = {};
			loadedKey = '';
			return;
		}
		loadedKey = '';
		productsByCode = {};

		const api = createProductsApi((input, init) =>
			fetch(input, { ...init, cache: 'no-cache', signal: controller.signal })
		);
		Promise.all(
			key.split(',').map(async (code) => {
				try {
					const { data, error } = await api.getProductV3(code);
					if (!error && data && data.status !== 'failure' && data.product != null) {
						return [code, data.product as unknown as Product] as const;
					}
				} catch {
					// Keep the barcode selected so the user can retry or remove it.
				}
				return null;
			})
		).then((entries) => {
			if (controller.signal.aborted) return;
			productsByCode = Object.fromEntries(entries.filter((entry) => entry !== null));
			loadedKey = key;
		});

		return () => controller.abort();
	});

	let comparisonTitle = $state('');
	let draftTitle = $state('');
	let isEditingTitle = $state(false);
	let titleInput: HTMLInputElement | null = $state(null);

	function generateShareUrl(): string {
		if (!browser) throw new Error('generateShareUrl can only be called inside browser');
		const barcodes = $compareStore.map((p) => p.code).join(',');
		const params = new SvelteURLSearchParams();
		params.set('barcodes', barcodes);
		if (comparisonTitle.trim()) {
			params.set('title', comparisonTitle.trim());
		}
		return `${window.location.origin}${resolve('/compare/shared')}?${params.toString()}`;
	}

	const toastCtx = getToastCtx();

	async function shareComparison() {
		if (!browser) return;
		const url = generateShareUrl();
		await shareContent(
			{
				title: $_('compare.share_title'),
				text: $_('compare.share_text'),
				url
			},
			{
				onClipboard: () => toastCtx.success($_('compare.toast.link_copied')),
				onError: () => toastCtx.error($_('compare.toast.copy_failed'))
			}
		);
	}

	function startEditingTitle() {
		draftTitle = comparisonTitle;
		isEditingTitle = true;
		setTimeout(() => titleInput?.focus(), 0);
	}

	function finishEditingTitle() {
		isEditingTitle = false;
		comparisonTitle = draftTitle.trim();
	}
</script>

<Metadata
	title={$_('compare.page_title', { default: 'Compare Products' })}
	description={$_('compare.page_description', {
		default: 'Compare nutritional information of food products'
	})}
/>

<div class="mx-4">
	<Card>
		<div class="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
			<div class="flex-1">
				{#if isEditingTitle}
					<input
						bind:this={titleInput}
						bind:value={draftTitle}
						type="text"
						placeholder={$_('compare.title_placeholder')}
						class="input-bordered input w-full max-w-md text-2xl font-bold input-lg"
						onblur={finishEditingTitle}
						onkeydown={(e) => {
							if (e.key === 'Enter') finishEditingTitle();
							if (e.key === 'Escape') {
								draftTitle = comparisonTitle;
								isEditingTitle = false;
							}
						}}
					/>
				{:else}
					<button
						class="group text-left transition-colors hover:text-primary"
						onclick={startEditingTitle}
					>
						<h1 class="text-2xl font-bold">
							{comparisonTitle || $_('compare.page_title')}
							<span class="ml-2 text-sm opacity-0 transition-opacity group-hover:opacity-50">
								✏️
							</span>
						</h1>
						<p class="text-xs text-base-content/50">{$_('compare.click_to_edit')}</p>
					</button>
				{/if}
			</div>
			<div class="flex flex-wrap items-center gap-2">
				{#if $compareStore.length > 0}
					<div class="flex flex-wrap items-center gap-2">
						<button
							class={[
								'btn btn-sm',
								{
									'btn-outline': comparisonMode === 'absolute',
									'btn-ghost': comparisonMode !== 'absolute'
								}
							]}
							onclick={() => (comparisonMode = 'absolute')}
						>
							{$_('compare.mode_absolute')}
						</button>

						<button
							class={[
								'btn btn-sm',
								{
									'btn-outline': comparisonMode === 'relative-first',
									'btn-ghost': comparisonMode !== 'relative-first'
								}
							]}
							onclick={() => (comparisonMode = 'relative-first')}
						>
							{$_('compare.mode_vs_first')}
						</button>

						<button
							class={[
								'btn btn-sm',
								{
									'btn-outline': comparisonMode === 'relative-best',
									'btn-ghost': comparisonMode !== 'relative-best'
								}
							]}
							onclick={() => (comparisonMode = 'relative-best')}
						>
							{$_('compare.mode_vs_best')}
						</button>
					</div>
					<button
						class="btn bg-white text-black btn-sm hover:bg-gray-200"
						onclick={shareComparison}
					>
						<IconMdiShareVariant class="h-4 w-4" />
						{$_('compare.share')}
					</button>
					<button class="btn btn-outline btn-sm" onclick={() => compareStore.clear()}>
						{$_('compare.clear_all')}
					</button>
				{/if}
			</div>
		</div>

		{#if $compareStore.length === 0}
			{#if !mounted}
				<div class="py-8 text-center">
					<span class="loading loading-lg loading-spinner text-primary"></span>
				</div>
			{:else}
				<div class="py-8 text-center">
					<p class="mb-4 text-lg">{$_('compare.no_products_selected')}</p>
					<p class="mb-4 text-sm text-gray-600">{$_('compare.add_products_hint')}</p>
					<a href={resolve('explore')} class="btn btn-primary">{$_('compare.browse_products')}</a>
				</div>
			{/if}
		{:else if loading || !mounted}
			<div class="py-8 text-center" role="status">
				<span class="loading loading-lg loading-spinner text-primary"></span>
				<p>{$_('compare.loading_products', { default: 'Loading current product data…' })}</p>
			</div>
		{:else}
			{#if failed.length > 0}
				<div class="mb-4 alert alert-warning">
					<div>
						<p>{$_('compare.load_failed', { default: 'Some products could not be loaded.' })}</p>
						{#each failed as { code } (code)}
							<div class="flex items-center gap-2">
								<span>{code}</span>
								<button
									class="btn btn-outline btn-sm"
									onclick={() => compareStore.removeProduct(code)}
								>
									{$_('compare.remove_unavailable', { default: 'Remove' })}
								</button>
							</div>
						{/each}
						<button class="btn btn-outline btn-sm" onclick={() => retryCount++}>
							{$_('compare.retry_loading', { default: 'Retry' })}
						</button>
					</div>
				</div>
			{/if}
			{#if products.length === 1}
				<div class="mb-4 alert alert-info">
					<IconMdiInformation class="h-5 w-5 flex-shrink-0" />
					<div>
						<p class="font-semibold">
							{$_('compare.single_product_title', {
								default: 'Add one more product to compare'
							})}
						</p>
						<p class="text-sm">
							{$_('compare.single_product_hint', {
								default:
									'Comparisons work with at least 2 products. Add another one to see how they stack up.'
							})}
						</p>
					</div>

					<a href={resolve('explore')} class="btn btn-primary btn-sm">
						{$_('compare.browse_products', { default: 'Browse Products' })}
					</a>
				</div>
			{/if}
			{#if products.length > 0}
				<ComparisonDisplay
					{products}
					{comparisonMode}
					onRemoveProduct={(code) => compareStore.removeProduct(code)}
					onReorderProduct={failed.length === 0
						? (from, to) => compareStore.reorder(from, to)
						: undefined}
				/>
			{/if}
		{/if}
	</Card>
</div>
