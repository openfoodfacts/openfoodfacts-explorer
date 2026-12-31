<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { MAP_FACETS } from '../map-facets';
	import { resolve } from '#lib/paths.js';
	import { goto } from '#lib/navigation.js';
	import { page } from '$app/state';
	import KnowledgePanels from '#lib/knowledgepanels/Panels.svelte';
	import Pagination from '#lib/Pagination.svelte';
	import { _ } from '#lib/i18n/index.js';
	import Breadcrumbs from '#lib/ui/Breadcrumbs.svelte';
	import BackLink from '#lib/ui/facets/BackLink.svelte';
	import { facetPairsHref, searchWithoutPage } from '#lib/ui/facets/facet-links.js';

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
	const showCountrySearch = $derived(!isNested && facet === 'countries');

	let countrySearchInput = $state(untrack(() => data.countrySearch ?? ''));
	let searchDebounce: ReturnType<typeof setTimeout> | undefined;
	// Tracks the latest trimmed query from local edits so stale search navigations don't overwrite newer typing.
	let pendingSearch: string | null = null;
	let searchNavInFlight = 0;

	afterNavigate(({ type }) => {
		// External navigations (Back/Forward, links, direct entry) always win over local input.
		if (type === 'popstate' || type === 'link' || type === 'enter') {
			clearTimeout(searchDebounce);
			searchDebounce = undefined;
			pendingSearch = null;
			countrySearchInput = data.countrySearch ?? '';
		}
	});

	beforeNavigate(({ type }) => {
		// Cancel the pending search when a link or Back/Forward navigation starts, so it cannot supersede it.
		if (type === 'popstate' || type === 'link') {
			clearTimeout(searchDebounce);
			searchDebounce = undefined;
			pendingSearch = null;
		}
	});

	$effect(() => {
		const fromUrl = data.countrySearch ?? '';
		if (pendingSearch !== null) {
			if (fromUrl === pendingSearch) {
				pendingSearch = null;
			}
			return;
		}
		if (fromUrl !== untrack(() => countrySearchInput.trim())) {
			countrySearchInput = fromUrl;
		}
	});

	$effect(() => {
		return () => {
			clearTimeout(searchDebounce);
			searchDebounce = undefined;
		};
	});

	function updateCountrySearch(value: string) {
		const params = new SvelteURLSearchParams(page.url.search);
		const trimmed = value.trim();
		if (trimmed) {
			params.set('country_search', trimmed);
		} else {
			params.delete('country_search');
		}
		params.delete('page');
		const target = params.size > 0 ? `?${params}` : page.url.pathname;
		searchNavInFlight += 1;
		goto(target, { reset: false, replace: true }).finally(() => {
			searchNavInFlight = Math.max(0, searchNavInFlight - 1);
			if (
				searchNavInFlight === 0 &&
				!searchDebounce &&
				pendingSearch === (data.countrySearch ?? '')
			) {
				pendingSearch = null;
			}
		});
	}

	function handleCountrySearchInput(value: string) {
		countrySearchInput = value;
		const trimmed = value.trim();
		clearTimeout(searchDebounce);
		searchDebounce = undefined;
		if (trimmed === (data.countrySearch ?? '') && searchNavInFlight === 0) {
			pendingSearch = null;
			return;
		}
		pendingSearch = trimmed;
		if (!trimmed) {
			updateCountrySearch('');
			return;
		}
		searchDebounce = setTimeout(() => {
			searchDebounce = undefined;
			updateCountrySearch(value);
		}, 180);
	}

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
		const params = new SvelteURLSearchParams(searchWithoutPage(page.url.search));
		params.delete('country_search');
		const query = params.size > 0 ? `?${params}` : '';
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
		<div class={showCountrySearch ? 'grid gap-4 sm:grid-cols-2' : ''}>
			{#if showCountrySearch}
				<label class="input w-full">
					<span class="label">
						{$_('facets.search_countries', { default: 'Search countries' })}
					</span>
					<input
						id="country_search"
						type="search"
						placeholder={$_('facets.search_countries_placeholder', {
							default: 'Filter by country name…'
						})}
						value={countrySearchInput}
						oninput={(e) => handleCountrySearchInput(e.currentTarget.value)}
					/>
				</label>
			{/if}
			<label class="select w-full">
				<span class="label">{$_('facets.page_size', { default: 'Page size' })}</span>
				<select
					id="page_size"
					value={`${data.pageSize}`}
					oninput={(e) => {
						clearTimeout(searchDebounce);
						searchDebounce = undefined;
						const params = new SvelteURLSearchParams(page.url.search);
						params.set('page_size', e.currentTarget.value);
						if (showCountrySearch) {
							const term = countrySearchInput.trim();
							if (term !== (data.countrySearch ?? '')) {
								params.delete('page');
							}
							if (term) params.set('country_search', term);
							else params.delete('country_search');
							pendingSearch = term;
							searchNavInFlight += 1;
							goto(`?${params}`).finally(() => {
								searchNavInFlight = Math.max(0, searchNavInFlight - 1);
								if (
									searchNavInFlight === 0 &&
									!searchDebounce &&
									pendingSearch === (data.countrySearch ?? '')
								) {
									pendingSearch = null;
								}
							});
							return;
						}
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
		{#if showCountrySearch && data.countrySearchIsPageLimited}
			<p class="mt-2 text-sm text-base-content/70">
				{$_('facets.country_search_page_limited', {
					default: 'Country search only filters values from the current page.'
				})}
			</p>
		{/if}
	</div>
</div>

<div>
	<h2 class="text-2xl font-bold">{$_('facets.products', { default: 'Products' })}</h2>

	<table class="table my-4 table-zebra">
		<thead>
			<tr>
				<th>{$_('facets.name', { default: 'Name' })}</th>
				<th>{$_('facets.known', { default: 'Known' })}</th>
				<th class="text-end">{$_('facets.products', { default: 'Products' })}</th>
			</tr>
		</thead>
		<tbody>
			{#each data.results.tags as tag (tag.id)}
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
						{#if showCountrySearch && data.countrySearch}
							{$_('facets.no_matching_countries', { default: 'No matching countries' })}
						{:else}
							{$_('facets.drilldown_empty', { default: 'No values found for these products.' })}
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>

	<Pagination page={data.page} totalPages={data.pages} pageUrl={pageHref} />
</div>
