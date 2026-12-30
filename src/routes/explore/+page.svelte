<script lang="ts">
	import Logo from '#lib/ui/Logo.svelte';
	import Metadata from '#lib/Metadata.svelte';
	import SearchBar from '#lib/ui/SearchBar.svelte';
	import { _ } from '#lib/i18n/index.js';
	import type { PageProps } from './$types';
	import WcProductCard from '#lib/ui/WcProductCard.svelte';
	import { goto } from '#lib/navigation.js';
	import { getWebsiteCtx } from '#lib/stores/website.js';
	let websiteCtx = getWebsiteCtx();

	let flavorSuffix = $derived($websiteCtx.flavor === 'food' ? '' : '_' + $websiteCtx.flavor);

	let { data }: PageProps = $props();
	let searchQuery = $state('');

	function handleSearch(query: string) {
		goto(`/search?q=${encodeURIComponent(query)}`);
	}
</script>

<Metadata
	title={$_('explore.title' + flavorSuffix)}
	description={$_('explore.subtitle' + flavorSuffix)}
/>

<section class="flex flex-col items-center justify-center bg-base-100 px-4 py-12">
	<Logo fetchpriority="high" />
	<h1 class="mb-2 text-center text-4xl font-bold text-primary drop-shadow-lg sm:text-5xl">
		{$_('explore.title' + flavorSuffix)}
	</h1>
	<p class="mb-6 max-w-2xl text-center text-lg text-primary">
		{$_('explore.subtitle' + flavorSuffix)}
	</p>
	<div class="mb-8 flex w-full max-w-xl justify-center">
		<SearchBar bind:searchQuery onSearch={handleSearch} />
	</div>
</section>

<div class="mx-auto w-full max-w-7xl px-4 pb-16">
	{#if data.sections}
		{#each data.sections as section (section.category)}
			<section class="mb-12">
				<h2 class="mb-4 text-2xl font-bold text-primary">
					{$_('explore.most_popular', {
						values: { category: section.category },
						default: 'Most popular {category}'
					})}
				</h2>
				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{#each section.products as product (product.code)}
						<div>
							<div class="indicator w-full indicator-center indicator-bottom">
								{#if product.scans_n != null}
									<p class="indicator-item badge text-xs badge-info select-none">
										{$_('explore.scans_count', {
											values: { count: product.scans_n },
											default: '{count} scans'
										})}
									</p>
								{/if}
								<WcProductCard product={data.productCardsByCode[product.code] ?? product} />
							</div>
						</div>
					{/each}
				</div>
			</section>
		{/each}
	{:else}
		<div class="flex h-32 items-center justify-center">
			<span class="loading loading-lg loading-spinner"></span>
		</div>
	{/if}
</div>
