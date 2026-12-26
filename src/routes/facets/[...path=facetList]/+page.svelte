<script lang="ts">
	import { MAP_FACETS } from '../map-facets';
	import { resolve } from '#lib/paths.js';
	import { goto } from '#lib/navigation.js';
	import { page } from '$app/state';
	import KnowledgePanels from '#lib/knowledgepanels/Panels.svelte';
	import Pagination from '#lib/Pagination.svelte';
	import { _, locale } from '#lib/i18n/index.js';
	import Breadcrumbs from '#lib/ui/Breadcrumbs.svelte';
	import BackLink from '#lib/ui/facets/BackLink.svelte';
	import { facetPairsHref, searchWithoutPage } from '#lib/ui/facets/facet-links.js';
	import {
		nextFacetSort,
		sortFacetTags,
		type FacetSort,
		type FacetSortColumn
	} from '../facet-sort';

	import IconMdiArrowDown from '@iconify-svelte/mdi/arrow-down';
	import IconMdiArrowUp from '@iconify-svelte/mdi/arrow-up';
	import IconMdiUnfoldMoreHorizontal from '@iconify-svelte/mdi/unfold-more-horizontal';

	import type { PageProps } from './$types';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import Metadata from '#lib/Metadata.svelte';

	import CountriesMap from '../CountriesMap.svelte';

	let { data }: PageProps = $props();

	function formatNumber(n: number) {
		return new Intl.NumberFormat().format(n);
	}

	function formatKnown(known: number) {
		if (known === -1) {
			return '—';
		}
		if (known === 1) {
			return 'Yes';
		}
		return 'No';
	}

	const list = $derived(data.list);
	const facet = $derived(list.listFacet);
	const facetName = $derived($_(`facets.names.${facet}`, { default: facet }));

	// Nested lists like /facets/brands/ferrero/categories only count the products of their filters
	const isNested = $derived(list.pairs.length > 0);

	// "Brands: ferrero › Labels: Organic"
	const filtersLabel = $derived.by(() => {
		const labels: string[] = [];
		for (let index = 0; index < list.pairs.length; index++) {
			const pair = list.pairs[index];
			const facetLabel = $_(`facets.names.${pair.facet}`, { default: pair.facet });
			labels.push(`${facetLabel}: ${data.pairNames[index]}`);
		}
		return labels.join(' › ');
	});

	/** Link to the products that have this value, keeping the search options. */
	function valueHref(value: string) {
		const pairs = [...list.pairs, { facet: facet, value: value }];
		const query = searchWithoutPage(page.url.search);
		return facetPairsHref(pairs, page.url.pathname, { query: query });
	}

	function pageHref(n: number) {
		const params = new SvelteURLSearchParams(page.url.search);
		params.set('page', n.toString());
		return facetPairsHref(list.pairs, page.url.pathname, {
			listFacet: facet,
			query: `?${params}`
		});
	}
	let sort = $state<FacetSort | null>(null);
	const sortedTags = $derived(sortFacetTags(data.results.tags, sort, $locale ?? undefined));

	function toggleSort(column: FacetSortColumn) {
		sort = nextFacetSort(sort, column);
	}

	function getAriaSort(column: FacetSortColumn): 'ascending' | 'descending' | 'none' {
		if (sort?.column !== column) return 'none';
		return sort.direction === 'asc' ? 'ascending' : 'descending';
	}
</script>

<svelte:head>
	{#if isNested}
		<meta name="robots" content="noindex" />
	{/if}
</svelte:head>

{#if isNested}
	<Metadata
		title={$_('facets.drilldown_website_title', {
			values: { facet: facetName, filters: filtersLabel },
			default: 'Exploring {facet} for {filters}'
		})}
		description={$_('facets.drilldown_website_description', {
			values: { facet: facetName, filters: filtersLabel },
			default: '{facet} of the products matching {filters} on Open Food Facts Explorer'
		})}
	/>

	<h2 class="my-8 flex items-center gap-2 text-3xl font-bold">
		<BackLink
			href={facetPairsHref(list.pairs, page.url.pathname, {
				query: searchWithoutPage(page.url.search)
			})}
			label={$_('facets.drilldown_back', {
				values: { filters: filtersLabel },
				default: 'Back to {filters}'
			})}
		/>
		<span>
			{$_('facets.drilldown_heading', {
				values: { facet: facetName, filters: filtersLabel },
				default: 'Exploring {facet} for {filters}'
			})}
		</span>
	</h2>
{:else}
	<Metadata
		title={$_('facets.facet_website_title', {
			default: 'Exploring {facet}',
			values: { facet: facetName }
		})}
		description={$_('facets.facet_website_description', {
			default: 'Discover {facet} on Open Food Facts Explorer.',
			values: { facet: facetName }
		})}
		canonicalUrl={data.canonicalUrl}
		alternates={data.alternates}
	/>

	<Breadcrumbs
		breadcrumbs={[
			{ name: $_('navigation.explore_by', { default: 'Explore by' }), href: resolve('facets') },
			{ name: facetName }
		]}
	/>

	<h2 class="mt-6 mb-8 flex items-center gap-2 text-3xl font-bold">
		<span>{facetName}</span>
	</h2>

	{#if Object.hasOwn(MAP_FACETS, facet)}
		<CountriesMap facet={data.mapResults} />
		{#if data.mapIsPageLimited}
			<p class="mt-2 text-sm text-base-content/70">
				{$_('facets.map_page_limited', {
					default: 'This map only includes data from the current page.'
				})}
			</p>
		{/if}
	{/if}
{/if}

<div class="my-8 flex gap-4 max-md:flex-col">
	{#if Object.entries(data.knowledgePanels).length > 0}
		<div class="grow">
			<h2 class="my-3 grow text-2xl font-bold">
				{$_('facets.knowledge_panels', { default: 'Knowledge panels' })}
			</h2>
			<KnowledgePanels panels={data.knowledgePanels} summary={false} />
		</div>
	{/if}

	<div class="grow">
		<h2 class="my-3 grow text-2xl font-bold">
			{$_('facets.search_options', { default: 'Search options' })}
		</h2>
		<label class="select w-full">
			<span class="label">{$_('facets.page_size', { default: 'Page size' })}</span>
			<select
				id="page_size"
				value={`${data.pageSize}`}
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
	</div>
</div>

{#snippet sortHeader(column: FacetSortColumn, label: string, alignEnd = false)}
	<th aria-sort={getAriaSort(column)} class={alignEnd ? 'text-end' : undefined}>
		<button
			type="button"
			class="inline-flex cursor-pointer items-center gap-1 rounded hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
			class:justify-end={alignEnd}
			onclick={() => toggleSort(column)}
		>
			<span>{label}</span>
			{#if sort?.column === column && sort.direction === 'asc'}
				<IconMdiArrowUp class="h-4 w-4 shrink-0" aria-hidden="true" />
			{:else if sort?.column === column && sort.direction === 'desc'}
				<IconMdiArrowDown class="h-4 w-4 shrink-0" aria-hidden="true" />
			{:else}
				<IconMdiUnfoldMoreHorizontal class="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
			{/if}
		</button>
	</th>
{/snippet}

<div>
	<h2 class="text-2xl font-bold">{$_('facets.products', { default: 'Products' })}</h2>

	{#if sort !== null}
		<p class="mt-2 text-sm text-base-content/70">
			{$_('facets.sort_page_limited', {
				default: 'Sorting only applies to the current page.'
			})}
		</p>
	{/if}

	<table class="table my-4 table-zebra">
		<thead>
			<tr>
				{@render sortHeader('name', $_('facets.name', { default: 'Name' }))}
				{@render sortHeader('known', $_('facets.known', { default: 'Known' }))}
				{@render sortHeader('products', $_('facets.products', { default: 'Products' }), true)}
			</tr>
		</thead>
		<tbody>
			{#each sortedTags as tag (tag.id)}
				<tr>
					<td>
						<a href={valueHref(tag.id)} class="link">{tag.name}</a>
					</td>
					<td>{formatKnown(tag.known)}</td>
					<td class="text-end">{formatNumber(tag.products)}</td>
				</tr>
			{:else}
				<tr>
					<td colspan="3">
						{$_('facets.drilldown_empty', { default: 'No values found for these products.' })}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>

	<Pagination page={data.page} totalPages={data.pages} pageUrl={pageHref} />
</div>
