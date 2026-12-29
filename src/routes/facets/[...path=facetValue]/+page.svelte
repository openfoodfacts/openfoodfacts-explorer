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
	import FacetSliceMenu from '#lib/ui/facets/FacetSliceMenu.svelte';
	import { facetPairsHref, searchWithoutPage } from '#lib/ui/facets/facet-links.js';

	import type { PageProps } from './$types';
	import {
		getChildCounts,
		getHierarchy,
		sortByCount,
		type HierarchyItem
	} from '#lib/api/taxonomy/hierarchy.js';

	let { data }: PageProps = $props();
	let {
		facet,
		results,
		knowledgePanels,
		tagKnowledgePanels,
		searchOptions,
		productAttributes,
		distributionData,
		mapFacet,
		facetPairs,
		pairNames
	} = $derived(data);

	const facetLabel = $derived(
		facet.value.replace(/^[a-z]{2,3}:(.+)$/, (_, name: string) => name.replaceAll('-', ' '))
	);

	const isNested = $derived(facetPairs.length > 1);

	// "Brands: ferrero › Categories: Spreads"
	const filtersLabel = $derived(
		facetPairs
			.map((pair, index) => {
				const facetLabel = $_(`facets.names.${pair.facet}`, { default: pair.facet });
				return `${facetLabel}: ${pairNames[index]}`;
			})
			.join(' › ')
	);

	/** Link to a country's own facet page, keeping the location prefix and search options without page. */
	function mapValueHref(value: string) {
		return facetPairsHref([{ facet: 'countries', value }], page.url.pathname, {
			query: searchWithoutPage(page.url.search)
		});
	}

	/** Link to this page without one of its filters, back on the first page. */
	function removeFilterHref(index: number) {
		const otherPairs = facetPairs.filter((_, pairIndex) => pairIndex !== index);
		const params = new SvelteURLSearchParams(page.url.search);
		params.delete('page');
		const query = params.size > 0 ? `?${params}` : '';
		return facetPairsHref(otherPairs, page.url.pathname, { query });
	}

	// Nested pages add one crumb per later pair, each linking to the page up to that pair
	const breadcrumbs = $derived.by(() => {
		const crumbs: { name: string; href?: string }[] = [
			{ name: $_('navigation.explore_by', { default: 'Explore by' }), href: resolve('facets') },
			{
				name: $_(`facets.names.${facet.name}`, { default: facet.name }),
				href: resolve('/facets/[...path=facetList]', { path: facet.name })
			}
		];
		const lastIndex = facetPairs.length - 1;
		for (let index = 0; index < facetPairs.length; index++) {
			const pair = facetPairs[index];
			let name = facetLabel;
			if (index > 0) {
				const pairFacetLabel = $_(`facets.names.${pair.facet}`, { default: pair.facet });
				name = `${pairFacetLabel}: ${pairNames[index]}`;
			}
			if (index === lastIndex) {
				crumbs.push({ name });
			} else {
				const pairsUpToHere = facetPairs.slice(0, index + 1);
				crumbs.push({ name, href: facetPairsHref(pairsUpToHere, page.url.pathname) });
			}
		}
		return crumbs;
	});

	// untrack: refetch only on facet/value change, not on page or sort.
	const facetName = $derived(data.facet.name);
	// The tag id, not data.facet.value, which is the display name on map facets.
	const facetValue = $derived(data.facetPairs[0].value);
	const noHierarchy = { parents: [] as HierarchyItem[], children: [] as HierarchyItem[] };
	// Parent and child links lead to single facet pages, so nested pages leave them out.
	const hierarchy = $derived.by(() => {
		const [name, value] = [facetName, facetValue];
		return browser && !isNested
			? untrack(() => getHierarchy(fetch, name, value, getLocale()).catch(() => noHierarchy))
			: Promise.resolve(noHierarchy);
	});
	const childCounts = $derived.by(() => {
		const [name, value] = [facetName, facetValue];
		return browser && !isNested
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

<svelte:head>
	{#if isNested}
		<meta name="robots" content="noindex" />
	{/if}
</svelte:head>

{#if isNested}
	<Metadata
		title={$_('facets.nested_website_title', {
			values: { filters: filtersLabel },
			default: 'Exploring {filters}'
		})}
		description={$_('facets.nested_website_description', {
			values: { filters: filtersLabel },
			default: 'Products matching {filters} on Open Food Facts Explorer'
		})}
	/>
{:else}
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
{/if}

<Breadcrumbs {breadcrumbs} />

<div class="mt-6 mb-8 flex items-start justify-between gap-4">
	<h2 class="flex min-w-0 items-center gap-2 text-3xl font-bold">
		{#if isNested}
			<span>
				{$_('facets.nested_heading', {
					values: { filters: filtersLabel },
					default: 'Exploring {filters}'
				})}
			</span>
		{:else}
			<span>{facetLabel}</span>
		{/if}
	</h2>
	{#if data.canExploreBy}
		<!-- A new menu for each page, so it starts closed and loads the values of that page -->
		{#key page.url.pathname}
			<FacetSliceMenu
				{facetPairs}
				pathname={page.url.pathname}
				query={searchWithoutPage(page.url.search)}
			/>
		{/key}
	{/if}
</div>

{#if isNested}
	<div class="-mt-4 mb-8 flex flex-wrap gap-2">
		{#each facetPairs as pair, index (pair.facet)}
			{const facetLabel = $derived($_(`facets.names.${pair.facet}`, { default: pair.facet }))}
			{const valueLabel = $derived(pairNames[index])}
			<a
				class="badge h-auto gap-1 badge-outline py-1 hover:badge-secondary"
				href={removeFilterHref(index)}
				title={$_('facets.remove_filter', {
					values: { filter: `${facetLabel}: ${valueLabel}` },
					default: 'Remove {filter}'
				})}
			>
				{facetLabel}: {valueLabel}
				<span aria-hidden="true">✕</span>
			</a>
		{/each}
	</div>
{/if}

{#snippet chips(items: HierarchyItem[], counts?: Map<string, number>)}
	{#each items as item (item.id)}
		<a
			class="badge h-auto badge-outline py-1 hover:badge-secondary"
			href={resolve('/facets/[...path=facetValue]', { path: `${facet.name}/${item.id}` })}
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
		{const expanded = $derived(childrenExpandedFor === facetValue)}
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
							{const sorted = $derived(sortByCount(children, counts))}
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
		<MapComponent
			facet={distributionData}
			getValueHref={facet.name === 'countries' ? mapValueHref : undefined}
		/>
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
				<span class="label w-50">{$_('search.sort_by_label')}</span>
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

			<label class="select w-full">
				<span class="label w-50">{$_('search.advanced_view')}</span>
				<select
					value={`${listView}`}
					oninput={(e) => {
						listView = e.currentTarget.value === 'true';
					}}
				>
					<option value="false">{$_('search.off', { default: 'Off' })}</option>
					<option value="true">{$_('search.on', { default: 'On' })}</option>
				</select>
			</label>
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
			return facetPairsHref(facetPairs, page.url.pathname, { query: `?${params}` });
		}}
	/>
</div>
