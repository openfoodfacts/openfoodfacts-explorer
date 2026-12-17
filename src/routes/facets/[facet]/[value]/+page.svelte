<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { resolve } from '#lib/paths.js';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { goto } from '#lib/navigation.js';
	import { page } from '$app/state';
	import { browser } from '$app/env';

	import { _, getLocale } from '#lib/i18n/index.js';
	import { personalizedSearch } from '#lib/stores/preferencesStore.js';

	import KnowledgePanels from '#lib/knowledgepanels/Panels.svelte';
	import Pagination from '#lib/Pagination.svelte';
	import Metadata from '#lib/Metadata.svelte';
	import ProductGrid from '#lib/ui/ProductGrid.svelte';
	import PersonalizedSearchToggle from '#lib/ui/PersonalizedSearchToggle.svelte';
	import Breadcrumbs from '#lib/ui/Breadcrumbs.svelte';

	import type { PageProps } from './$types';
	import {
		getChildCounts,
		getHierarchy,
		sortByCount,
		type HierarchyItem
	} from '#lib/api/taxonomy/hierarchy.js';
	import IconMdiSortVariant from '@iconify-svelte/mdi/sort-variant';
	import IconMdiViewGrid from '@iconify-svelte/mdi/view-grid';
	import IconMdiViewList from '@iconify-svelte/mdi/view-list';

	let { data }: PageProps = $props();
	let {
		facet,
		results,
		knowledgePanels,
		tagKnowledgePanels,
		searchOptions,
		productAttributes,
		distributionData,
		mapFacet
	} = $derived(data);

	const facetLabel = $derived(
		facet.value.replace(/^[a-z]{2,3}:(.+)$/, (_, name: string) => name.replaceAll('-', ' '))
	);

	// untrack: refetch only on facet/value change, not on page or sort.
	const facetName = $derived(data.facet.name);
	// The tag id, not data.facet.value, which is the display name on map facets.
	const facetValue = $derived(page.params.value ?? '');
	const noHierarchy = { parents: [] as HierarchyItem[], children: [] as HierarchyItem[] };
	const hierarchy = $derived.by(() => {
		const [name, value] = [facetName, facetValue];
		return browser
			? untrack(() => getHierarchy(fetch, name, value, getLocale()).catch(() => noHierarchy))
			: Promise.resolve(noHierarchy);
	});
	const childCounts = $derived.by(() => {
		const [name, value] = [facetName, facetValue];
		return browser
			? untrack(() => getChildCounts(fetch, name, value, getLocale()))
			: Promise.resolve(new Map<string, number>());
	});

	let listView = $state(false);

	const CHILDREN_SHOWN = 8;
	let childrenExpandedFor: string | null = $state(null);

	let MapComponent: typeof import('../CountriesMap.svelte').default | null = $state(null);
	onMount(async () => {
		MapComponent = (await import('../CountriesMap.svelte')).default;
	});
</script>

<Metadata
	title={$_('facets.facet_value_website_title', {
		values: { facet: facet.name, value: facetLabel }
	})}
	description={$_('facets.facet_value_website_description', {
		values: { facet: facet.name, value: facetLabel }
	})}
	canonicalUrl={data.canonicalUrl}
	alternates={data.alternates}
/>

<Breadcrumbs
	breadcrumbs={[
		{ name: $_('navigation.explore_by', { default: 'Explore by' }), href: resolve('facets') },
		{
			name: $_(`facets.names.${facet.name}`, { default: facet.name }),
			href: resolve('/facets/[facet]', { facet: facet.name })
		},
		{ name: facetLabel }
	]}
/>

<h2 class="mt-6 mb-8 flex items-center gap-2 text-3xl font-bold">
	<span>{facetLabel}</span>
</h2>

{#snippet chips(items: HierarchyItem[], counts?: Map<string, number>)}
	{#each items as item (item.id)}
		<a
			class="badge h-auto badge-outline py-1 hover:badge-secondary"
			href={resolve('/facets/[facet]/[value]', { facet: facet.name, value: item.id })}
		>
			{item.name}
			{#if counts?.has(item.name)}
				<span class="text-[10px] opacity-60">
					{counts.get(item.name)?.toLocaleString(getLocale())}
				</span>
			{/if}
		</a>
	{/each}
{/snippet}

{#await hierarchy}
	<div class="-mt-4 mb-8 flex items-center gap-2 text-sm opacity-70">
		<span class="loading loading-sm loading-spinner"></span>
		{$_('general.loading', { default: 'Loading…' })}
	</div>
{:then { parents, children }}
	{#if parents.length || children.length}
		{@const expanded = childrenExpandedFor === facetValue}
		<div class="-mt-4 mb-8 flex flex-col gap-3">
			{#if parents.length}
				<div class="flex flex-col gap-2 sm:flex-row">
					<span class="w-24 shrink-0 pt-1 text-sm font-semibold opacity-70">
						{$_('facets.hierarchy_belongs_to', { default: 'Belongs to' })}
					</span>
					<div class="flex flex-wrap gap-2">{@render chips(parents)}</div>
				</div>
			{/if}
			{#if children.length}
				<div class="flex flex-col gap-2 sm:flex-row">
					<span class="w-24 shrink-0 pt-1 text-sm font-semibold opacity-70">
						{$_('facets.hierarchy_includes', { default: 'Includes' })}
					</span>
					<div class="flex flex-wrap items-center gap-2">
						{#await childCounts}
							{@render chips(expanded ? children : children.slice(0, CHILDREN_SHOWN))}
						{:then counts}
							{@const sorted = sortByCount(children, counts)}
							{@render chips(expanded ? sorted : sorted.slice(0, CHILDREN_SHOWN), counts)}
						{/await}
						{#if !expanded && children.length > CHILDREN_SHOWN}
							<button
								type="button"
								class="btn btn-ghost btn-xs"
								onclick={() => (childrenExpandedFor = facetValue)}
							>
								{$_('facets.hierarchy_more', {
									values: { count: children.length - CHILDREN_SHOWN },
									default: '+ {count} more'
								})}
							</button>
						{/if}
					</div>
				</div>
			{/if}
		</div>
	{/if}
{/await}

{#if distributionData && MapComponent && mapFacet}
	<div class="my-8 w-full">
		<h2 class="mb-4 text-2xl font-bold">
			{$_(mapFacet.heading, {
				default: mapFacet.defaultHeading
			})}
		</h2>
		<MapComponent facet={distributionData} />
		{#if data.mapIsPageLimited}
			<p class="mt-2 text-sm text-base-content/70">
				{$_('facets.map_page_limited', {
					default: 'This map only includes data from the current page.'
				})}
			</p>
		{/if}
	</div>
{/if}

<div class="my-8 flex w-full flex-col gap-4">
	{#if 'root' in tagKnowledgePanels || Object.entries(knowledgePanels).length > 0}
		<div class="w-full">
			<h2 class="mb-2 grow text-2xl font-bold">
				{$_('facets.knowledge_panels', { default: 'Knowledge panels' })}
			</h2>
			{#if 'root' in tagKnowledgePanels}
				<KnowledgePanels panels={tagKnowledgePanels} roots={['root']} summary={false} />
			{/if}
			<KnowledgePanels panels={knowledgePanels} summary={false} />
		</div>
	{/if}

	<div class="w-full space-y-2">
		<h2 class="mb-2 grow text-2xl font-bold">
			{$_('facets.search_options', { default: 'Search options' })}
		</h2>
		<div class="grid gap-4 md:grid-cols-3">
			<label class="select w-full">
				<span class="label w-50">{$_('search.page_size')}</span>
				<select
					value={`${results.page_size}`}
					oninput={(e) => {
						const params = new SvelteURLSearchParams(page.url.search);
						params.set('page_size', e.currentTarget.value);
						goto(`?${params}`);
					}}
				>
					<option value="10">10</option>
					<option value="50">50</option>
					<option value="100">100</option>
					<option value="200">200</option>
				</select>
			</label>

			<label class="select w-full">
				<span class="label w-50 gap-1">
					<IconMdiSortVariant class="h-4 w-4" />
					{$_('search.sort_by_label')}
				</span>
				<select
					value={searchOptions.sortBy || 'last_modified_t'}
					oninput={(e) => {
						const params = new SvelteURLSearchParams(page.url.search);
						params.set('sort_by', e.currentTarget.value);
						goto(`?${params}`);
					}}
				>
					<option value="popularity">
						{$_('search.sort_popularity', { default: 'Popularity' })}
					</option>
					<option value="nutriscore_score">{$_('nutriscore')}</option>
					<option value="environmental_score_score">{$_('ecoscore')}</option>
					<option value="created_t">{$_('search.creation_date')}</option>
					<option value="last_modified_t">{$_('search.last_modified_date')}</option>
				</select>
			</label>

			<div class="flex flex-col gap-1">
				<div class="join" role="group">
					<button
						type="button"
						class="btn join-item gap-2"
						class:btn-primary={!listView}
						class:btn-outline={listView}
						onclick={() => (listView = false)}
						aria-pressed={!listView}
					>
						<IconMdiViewGrid class="h-4 w-4" />
						{$_('search.grid_view', { default: 'Grid view' })}
					</button>
					<button
						type="button"
						class="btn join-item gap-2"
						class:btn-primary={listView}
						class:btn-outline={!listView}
						onclick={() => (listView = true)}
						aria-pressed={listView}
					>
						<IconMdiViewList class="h-4 w-4" />
						{$_('search.list_view', { default: 'List view' })}
					</button>
				</div>
			</div>
		</div>
	</div>
</div>

<div class="my-8">
	<h2 class="text-2xl font-bold">{$_('facets.products', { default: 'Products' })}</h2>
	<div class="my-8">
		{#if !listView}
			<!-- Preferences Collapsible Section -->
			<div class="mb-4">
				<PersonalizedSearchToggle></PersonalizedSearchToggle>
			</div>
			<ProductGrid
				products={results.products}
				attributes={productAttributes}
				sortByScore={$personalizedSearch.classifyProductsEnabled}
			/>
		{:else}
			<table class="table my-4">
				<thead>
					<tr>
						<th>{$_('facets.code', { default: 'Code' })}</th>
						<th>{$_('facets.name', { default: 'Name' })}</th>
					</tr>
				</thead>
				<tbody>
					{#each results.products as { product_name, code } (code)}
						<tr
							class="cursor-pointer hover:bg-base-200"
							onclick={() => goto(resolve('/products/[barcode]', { barcode: code }))}
						>
							<td>
								<a href={resolve('/products/[barcode]', { barcode: code })} class="link">
									{code}
								</a>
							</td>
							<td>
								<a href={resolve('/products/[barcode]', { barcode: code })}>
									{product_name}
								</a>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>
	<Pagination
		page={results.page}
		totalPages={results.page_size > 0 ? Math.ceil(results.count / results.page_size) : 0}
		pageUrl={(n) => {
			const params = new SvelteURLSearchParams(page.url.search);
			params.set('page', n.toString());
			return `${resolve('/facets/[facet]/[value]', { facet: facet.name, value: facetValue })}?${params}`;
		}}
	/>
</div>
