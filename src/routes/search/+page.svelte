<script lang="ts">
	import { resolve } from '#lib/paths.js';
	import { slide } from 'svelte/transition';
	import { tracker, trackOffEvent, trackOffSiteSearch } from '#lib/analytics.js';

	import { navigating, page } from '$app/state';
	import { beforeNavigate } from '$app/navigation';
	import { goto } from '#lib/navigation.js';
	import { onDestroy } from 'svelte';

	import { _ } from '#lib/i18n/index.js';
	import { preferences } from '#lib/settings.js';
	import { SORT_OPTIONS } from '#lib/const.js';
	import {
		addExcludeFacet,
		addIncludeFacet,
		removeExcludeFacet,
		removeIncludeFacet,
		toggleExcludeFacet,
		toggleIncludeFacet,
		type FacetsSelection
	} from '#lib/search/facet-selection.js';
	import { extractQuery, parseLuceneFacets, toLuceneString } from '#lib/search/lucene.js';
	import {
		attributesToDefaultPreferences,
		personalizedSearch,
		type AttributeGroup
	} from '#lib/stores/preferencesStore.js';
	import { personalizeSearchResults } from '#lib/productScoring.js';
	import Pagination from '#lib/Pagination.svelte';
	import Metadata from '#lib/Metadata.svelte';
	import SearchOptionsFooter from '#lib/ui/SearchOptionsFooter.svelte';
	import VegaChart from '#lib/ui/charts/VegaChart.svelte';
	import PreferencesForm from '#lib/ui/preferences/PreferencesForm.svelte';

	import IconMdiChevronDown from '@iconify-svelte/mdi/chevron-down';
	import IconMdiOpenInNew from '@iconify-svelte/mdi/open-in-new';
	import IconMdiChartBar from '@iconify-svelte/mdi/chart-bar';
	import IconMdiCog from '@iconify-svelte/mdi/cog';
	import IconMdiDownload from '@iconify-svelte/mdi/download';
	import IconMdiShareVariant from '@iconify-svelte/mdi/share-variant';
	import IconMdiDatabase from '@iconify-svelte/mdi/database';
	import type { PageProps } from './$types';
	import FacetBar from './FacetBar.svelte';
	import SearchSidebar from './SearchSidebar.svelte';
	import ActiveFiltersBar from './ActiveFiltersBar.svelte';
	import ChartBuilder from './ChartBuilder.svelte';
	import { sameExceptCharts } from '#lib/search/chart-fields.js';
	import WcProductCard from '#lib/ui/WcProductCard.svelte';
	import BulkActionsBar from '#lib/ui/bulk/BulkActionsBar.svelte';
	import BulkSelectCheckbox from '#lib/ui/bulk/BulkSelectCheckbox.svelte';
	import { canUseBulkActions } from '#lib/bulkActions.js';
	import { bulkSelection } from '#lib/stores/bulkSelectionStore.js';
	import { getPermissionsCtx } from '#lib/stores/user.js';
	import type { SearchResult } from '#lib/api/search.js';
	import { getToastCtx } from '#lib/stores/toasts.js';
	import { exportSearchResultsCsv } from '#lib/utils/searchCsvExport.js';
	import { shareContent } from '#lib/utils/webShare.js';
	import { SvelteURLSearchParams } from 'svelte/reactivity';

	let { data }: PageProps = $props();
	let { search: searchResult } = $derived(data);
	const toastCtx = getToastCtx();
	let isExportingCsv = $state(false);
	let isNavigatingToSearch = $derived(navigating.to?.route.id === '/search');

	// Score with the server defaults until the user saves preferences, like the product page.
	let scoringPreferences = $derived(
		$personalizedSearch.userPreferences.length > 0
			? $personalizedSearch.userPreferences
			: attributesToDefaultPreferences((data.attributeGroups ?? []) as AttributeGroup[])
	);

	let sortedProducts = $derived.by(() => {
		if (!searchResult?.hits || searchResult.hits.length === 0 || !data.attributesByCode) return [];

		const associateAttributes = (p: SearchResult['hits'][number]) => ({
			product: p,
			attributes: data.attributesByCode[p.code] || []
		});

		const productsWithAttributes = searchResult.hits.map(associateAttributes);
		const personalizedResults = personalizeSearchResults(
			productsWithAttributes,
			scoringPreferences,
			$personalizedSearch.classifyProductsEnabled
		);

		return personalizedResults.map(({ product, scoreData }) => ({
			product: product.product,
			scoreData
		}));
	});

	let visibleProducts = $derived(sortedProducts.filter(({ product }) => product.code != null));

	const permissions = getPermissionsCtx();
	const bulkEnabled = $derived(canUseBulkActions(permissions, $preferences));

	// State for showing/hiding graphs
	let showGraphs = $state(false);

	// State for showing/hiding preferences
	let showPreferences = $state(false);

	// State for showing/hiding advanced options panel
	let showAdvancedOptions = $state(false);

	let selectedSort = $derived.by(() => {
		const url = new URL(page.url.href);
		const sortValue = url.searchParams.get('sort_by') || '-unique_scans_n';
		return SORT_OPTIONS.find((opt) => opt.value === sortValue) || SORT_OPTIONS[0];
	});

	let sortDropdown: HTMLDetailsElement | null = $state(null);

	function getSelectedSortLabel() {
		return selectedSort.label;
	}

	function handleSortChange(value: string) {
		if (sortDropdown) sortDropdown.open = false; // Close the dropdown

		const nextSort = SORT_OPTIONS.find((opt) => opt.value === value) || SORT_OPTIONS[0];
		const newUrl = new URL(page.url.href);
		newUrl.searchParams.set('sort_by', nextSort.value);
		window.scrollTo(0, 0);
		goto(newUrl.toString(), { reset: false });
	}

	function getSearchPageUrl(nextPage: number) {
		const params = new SvelteURLSearchParams(page.url.search);
		params.set('page', nextPage.toString());
		return `${resolve('search')}?${params}`;
	}

	function navigateToSearchPage(nextPage: number) {
		window.scrollTo(0, 0);
		void goto(getSearchPageUrl(nextPage), { reset: false });
	}

	// Local state for UI facet toggling, synced with data.query from server
	// eslint-disable-next-line svelte/prefer-writable-derived
	let localFacets = $state<FacetsSelection>({});

	$effect(() => {
		localFacets = parseLuceneFacets(data.query);
	});

	let totalActiveFilters = $derived.by(() => {
		let count = 0;
		for (const sel of Object.values(localFacets)) {
			if (sel.include) count += sel.include.length;
			if (sel.exclude) count += sel.exclude.length;
		}
		return count;
	});

	let debounceTimer: ReturnType<typeof setTimeout> | null = null;

	function clearPendingTimer() {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}
	}

	beforeNavigate(({ shallow, from, to }) => {
		if (shallow) return;
		// A chart selection change must not cancel a pending filter update.
		if (from && to && from.url.href !== to.url.href && sameExceptCharts(from.url, to.url)) return;

		clearPendingTimer();
	});

	onDestroy(() => {
		clearPendingTimer();
	});

	function updateFacets(nextFacets: FacetsSelection, immediate: boolean = false) {
		// Update local state immediately so UI (chips, badges, buttons) changes in 0ms
		localFacets = nextFacets;

		clearPendingTimer();

		const applyNavigation = () => {
			const mainQuery = extractQuery(data.query);
			const newQuery = toLuceneString(mainQuery, nextFacets);
			const newUrl = new URL(page.url.href);
			newUrl.searchParams.set('q', newQuery);
			newUrl.searchParams.set('page', '1');

			if (newUrl.toString() !== page.url.toString()) {
				goto(newUrl.toString(), { reset: false, replace: true });
			}
		};

		if (immediate) {
			applyNavigation();
		} else {
			debounceTimer = setTimeout(applyNavigation, 3000);
		}
	}

	let mainSearchTerm = $derived(extractQuery(data.query));
	let cleanedQuery = $derived(mainSearchTerm.replace(/[\s-]/g, ''));
	let queryIsBarcode = $derived(/^\d{5,18}$/.test(cleanedQuery));
	let barcodeInput = $state('');
	let encodedMainSearchTerm = $derived(encodeURIComponent(mainSearchTerm));
	let sidebarHidden = $state(false);
	let trackedSearchKey = $state<string | null>(null);

	// Track each loaded search once. Page views remain responsible for
	// navigation tracking; this provides structured search reporting.
	$effect(() => {
		const currentTracker = $tracker;
		const searchKey = `${data.query}|${searchResult.count}`;
		if (!currentTracker || trackedSearchKey === searchKey) return;

		trackedSearchKey = searchKey;
		trackOffSiteSearch(mainSearchTerm, searchResult.count);
		if (searchResult.count === 0) trackOffEvent('search', 'no_results');
	});

	async function shareSearch() {
		await shareContent(
			{
				url: page.url.href,
				title: $_('search.title', {
					values: { query: data.query },
					default: 'Search - {query}'
				}),
				text: $_('search.share_text', {
					values: { query: mainSearchTerm },
					default: 'Check out these search results on Open Food Facts: {query}'
				})
			},
			{
				onClipboard: () =>
					toastCtx.success(
						$_('product.toast.copied_link', { default: 'Link copied to clipboard!' })
					),
				onError: () =>
					toastCtx.error($_('product.toast.failed_copy', { default: 'Failed to copy link' }))
			}
		);
	}

	async function handleExportCsv() {
		if (isExportingCsv || visibleProducts.length === 0) return;

		isExportingCsv = true;
		try {
			const exportedCount = await exportSearchResultsCsv(
				visibleProducts.map(({ product }) => product),
				(barcode) => resolve('/products/[barcode]', { barcode })
			);

			toastCtx.success(
				$_('search.export_csv_success', {
					values: { count: exportedCount },
					default: 'Exported {count} products'
				})
			);
		} catch (err) {
			console.error('CSV export failed:', err);
			toastCtx.error($_('search.export_csv_error', { default: 'Failed to export search results' }));
		} finally {
			isExportingCsv = false;
		}
	}
</script>

<Metadata
	title={$_('search.title', { values: { query: data.query } })}
	description={$_('search.description', { values: { query: data.query } })}
/>

<!-- Superset SQL Promo Banner -->
<div
	class="my-4 alert border-base-300 alert-outline bg-linear-to-r from-primary/10 via-secondary/10 to-accent/10 max-md:hidden dark:from-primary/5 dark:via-secondary/5 dark:to-accent/5"
>
	<div class="shrink-0 rounded-lg bg-primary/15 p-2 text-primary">
		<IconMdiDatabase class="h-6 w-6" />
	</div>
	<div class="flex items-center gap-3">
		<div class="text-sm">
			<div class="font-bold text-primary">
				{$_('search.superset_promo_title', { default: 'Query OFF with SQL' })}
			</div>
			<span class="text-base-content/90">
				{$_('search.superset_promo_desc', {
					default:
						'Unlock the power of open data! Explore the full Open Food Facts database using SQL queries, custom charts, and shared dashboards.'
				})}
			</span>
		</div>
	</div>
	<div class="flex flex-wrap gap-2">
		<a
			href="https://sql.openfoodfacts.org/sqllab/"
			target="_blank"
			rel="noopener noreferrer"
			class="btn w-full btn-secondary btn-sm"
		>
			<IconMdiOpenInNew class="h-4 w-4 " />
			<span>{$_('search.superset_query', { default: 'Start a query' })}</span>
		</a>
		<a
			href="https://sql.openfoodfacts.org/superset/dashboard/p/njB1mRrxve2/"
			target="_blank"
			rel="noopener noreferrer"
			class="btn w-full btn-outline btn-sm"
		>
			<IconMdiOpenInNew class="h-4 w-4" />
			<span>{$_('search.superset_discover', { default: 'Documentation' })}</span>
		</a>
	</div>
</div>

<div class="mb-6 flex w-full flex-wrap items-center justify-between gap-4">
	<h2 class="text-xl font-bold text-base-content">
		{#if isNavigatingToSearch}
			<span class="block h-7 w-64 skeleton rounded"></span>
			<span class="mt-2 block h-4 w-80 skeleton rounded"></span>
		{:else}
			<span class="block">
				{$_('search.searching_for', {
					values: { term: mainSearchTerm },
					default: 'Searching for "{term}"'
				})}
			</span>
			<span class="mt-1 block text-sm font-normal text-base-content/70">
				{$_(
					searchResult.is_count_exact === false
						? 'search.results_summary_inexact'
						: 'search.results_summary',
					{
						values: {
							total: searchResult.count,
							displayed: visibleProducts.length,
							time: (searchResult.took / 1000).toFixed(2)
						},
						default:
							searchResult.is_count_exact === false
								? 'More than {total} results - showing {displayed} on this page ({time} seconds)'
								: '{total} results - showing {displayed} on this page ({time} seconds)'
					}
				)}
			</span>
		{/if}
	</h2>
	<div class="flex w-full items-center gap-2 sm:w-auto">
		<!-- Sort By Dropdown -->
		<details
			class="dropdown relative dropdown-end min-w-0 flex-1 open:z-50 sm:flex-none"
			bind:this={sortDropdown}
		>
			<summary
				class="sm:rounded-btn btn flex w-full items-center justify-between gap-2 rounded-full btn-outline px-4 text-xs btn-sm sm:w-64 sm:text-sm"
			>
				<span class="truncate">{getSelectedSortLabel()}</span>
				<IconMdiChevronDown class="h-4 w-4 shrink-0" />
			</summary>
			<ul
				class="menu dropdown-content absolute top-full right-0 z-50 mt-1 w-60 rounded-box border border-base-300 bg-base-100 p-2 shadow-xl max-sm:right-auto max-sm:left-0 sm:w-64"
			>
				{#each SORT_OPTIONS as { label, value } (value)}
					<li>
						<button
							class="w-full text-left leading-tight break-words whitespace-normal"
							onclick={() => handleSortChange(value)}
						>
							{$_(label)}
						</button>
					</li>
				{/each}
			</ul>
		</details>

		<!-- Advanced Options Toggle -->
		<button
			class={[
				'btn shrink-0 gap-2 btn-sm',
				{ 'btn-primary': showAdvancedOptions, 'btn-outline': !showAdvancedOptions }
			]}
			onclick={() => (showAdvancedOptions = !showAdvancedOptions)}
		>
			<IconMdiCog class="h-4 w-4" />
			<span>{$_('search.advanced_view', { default: 'Advanced Options' })}</span>
		</button>
	</div>
</div>

<!-- Advanced Options Panel (Collapsible) -->
{#if showAdvancedOptions}
	<div
		class="card mb-6 border border-base-300 bg-base-200/50 p-3 shadow-xs md:p-6"
		transition:slide={{ duration: 300 }}
	>
		<!-- Content Column: Query info & Classic tools -->
		<div class="flex flex-col gap-5">
			<label class="form-control w-full">
				<span class="label-text mb-1 block text-sm font-semibold text-base-content/80">
					{$_('search.raw_query_label', { default: 'Raw Query' })}
				</span>
				<input
					type="text"
					class="input-bordered input w-full font-mono text-sm"
					value={data.query}
					disabled
					readonly
				/>
			</label>

			<div class="flex flex-col gap-2">
				<span class="text-sm font-semibold text-base-content/80">
					{$_('search.classic_tools', { default: 'Classic Tools:' })}
				</span>
				<div class="flex flex-wrap gap-2">
					<a
						href={`https://world.openfoodfacts.org/cgi/search.pl?action=display&sort_by=unique_scans_n&page_size=20&graph=1&search_terms=${encodedMainSearchTerm}`}
						target="_blank"
						rel="noopener noreferrer"
						class="btn h-auto w-full btn-soft py-1.5 btn-sm md:w-fit"
					>
						{$_('search.generate_graphs_classic', {
							values: { term: mainSearchTerm },
							default: 'Generate graphs for {term} (classic version)'
						})}
						<IconMdiOpenInNew class="h-4 w-4" />
					</a>
					<a
						href={`https://world.openfoodfacts.org/cgi/search.pl?action=display&sort_by=unique_scans_n&page_size=20&search_terms=${encodedMainSearchTerm}`}
						target="_blank"
						rel="noopener noreferrer"
						class="btn h-auto w-full btn-soft py-1.5 btn-sm md:w-fit"
					>
						{$_('search.advanced_search_classic', {
							values: { term: mainSearchTerm },
							default: 'Advanced Search for {term} (classic version)'
						})}
						<IconMdiOpenInNew class="h-4 w-4" />
					</a>
				</div>
			</div>

			{#if searchResult.count > 0}
				<div class="flex flex-col gap-2">
					<span class="text-sm font-semibold text-base-content/80">
						{$_('search.charts_title', { default: 'Search Analytics' })}:
					</span>
					<button
						class="btn w-full gap-2 btn-secondary btn-sm md:w-fit"
						onclick={() => (showGraphs = !showGraphs)}
					>
						<IconMdiChartBar class="h-4 w-4" />
						{showGraphs
							? $_('search.hide_graphs', { default: 'Hide Graphs' })
							: $_('search.show_graphs', { default: 'Show Graphs' })}
					</button>
					{#if showGraphs}
						<div class="mt-2 grid grid-cols-1 gap-4" transition:slide={{ duration: 300 }}>
							<ChartBuilder query={data.query} />
							{#each Object.entries(searchResult.charts ?? {}) as [chartKey, chartSpec] (chartKey)}
								<div
									class="border-t border-base-300 pt-3 md:rounded-lg md:border md:border-base-200 md:bg-base-100 md:p-4 md:shadow-sm"
								>
									<VegaChart
										spec={chartSpec}
										height={300}
										title={$_('search.chart_title', {
											values: { chartKey: chartKey.replace(/_/g, ' ').replace(':', ' vs ') },
											default: '{chartKey}'
										})}
									/>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</div>

		<!-- Bottom Row: Edit Preferences & Personalization -->
		<div class="mt-6 flex flex-col gap-4 border-t border-base-300/60 pt-6">
			<label class="label cursor-pointer justify-start gap-4 p-0">
				<input
					type="checkbox"
					class="toggle toggle-primary"
					bind:checked={$personalizedSearch.classifyProductsEnabled}
				/>
				<div class="flex min-w-0 flex-1 flex-col">
					<span class="label-text text-sm font-semibold whitespace-normal">
						{$_('preferences.classify_products', {
							default: 'Enable Personalized Product Classification'
						})}
					</span>
					<span class="text-xs whitespace-normal text-base-content/60">
						{$_('preferences.classify_products_desc', {
							default: 'Enable personalized product classification based on your preferences.'
						})}
					</span>
				</div>
			</label>

			<div class="collapse-arrow collapse border border-base-300 bg-base-100">
				<input type="checkbox" bind:checked={showPreferences} />
				<div class="collapse-title flex items-center gap-2 text-sm font-medium">
					<IconMdiCog class="h-4 w-4" />
					{$_('preferences.edit_preferences')}
				</div>
				<div class="collapse-content">
					<PreferencesForm
						onClose={() => (showPreferences = false)}
						groups={data.attributeGroups as AttributeGroup[]}
					/>
				</div>
			</div>
		</div>
	</div>
{/if}

<!-- Active Filters Bar -->
<ActiveFiltersBar
	selectedFacets={localFacets}
	facets={searchResult.facets}
	onRemoveInclude={(facetKey, val) => {
		const next = removeIncludeFacet(localFacets, facetKey, val);
		updateFacets(next);
	}}
	onRemoveExclude={(facetKey, val) => {
		const next = removeExcludeFacet(localFacets, facetKey, val);
		updateFacets(next);
	}}
	onClearAll={() => {
		updateFacets({}, true);
	}}
/>

<div
	class={[
		'relative w-full pb-[4.5rem] transition-all duration-300 lg:grid lg:gap-8',
		sidebarHidden ? 'lg:grid-cols-1' : 'lg:grid-cols-[auto_1fr]'
	]}
>
	<!-- Desktop Sidebar -->
	<SearchSidebar
		bind:hidden={sidebarHidden}
		{totalActiveFilters}
		facets={searchResult.facets}
		selectedFacets={localFacets}
		onToggleInclude={(key, val) => {
			const next = toggleIncludeFacet(localFacets, key, val);
			updateFacets(next);
		}}
		onToggleExclude={(key, val) => {
			const next = toggleExcludeFacet(localFacets, key, val);
			updateFacets(next);
		}}
		onAddInclude={(key, val) => {
			const next = addIncludeFacet(localFacets, key, val);
			updateFacets(next);
		}}
		onAddExclude={(key, val) => {
			const next = addExcludeFacet(localFacets, key, val);
			updateFacets(next);
		}}
		onRemoveInclude={(key, val) => {
			const next = removeIncludeFacet(localFacets, key, val);
			updateFacets(next);
		}}
		onRemoveExclude={(key, val) => {
			const next = removeExcludeFacet(localFacets, key, val);
			updateFacets(next);
		}}
	/>

	<div class="flex w-full min-w-0 flex-col">
		<!-- Mobile/Tablet Facet Bar (Only visible on < lg) -->
		<div class="mt-2 mb-1 max-md:-mx-4 lg:hidden" id="facets">
			<FacetBar
				facets={searchResult.facets}
				selectedFacets={localFacets}
				onToggleInclude={(key, val) => {
					const next = toggleIncludeFacet(localFacets, key, val);
					updateFacets(next);
				}}
				onToggleExclude={(key, val) => {
					const next = toggleExcludeFacet(localFacets, key, val);
					updateFacets(next);
				}}
				onAddInclude={(key, val) => {
					const next = addIncludeFacet(localFacets, key, val);
					updateFacets(next);
				}}
				onAddExclude={(key, val) => {
					const next = addExcludeFacet(localFacets, key, val);
					updateFacets(next);
				}}
				onRemoveInclude={(key, val) => {
					const next = removeIncludeFacet(localFacets, key, val);
					updateFacets(next);
				}}
				onRemoveExclude={(key, val) => {
					const next = removeExcludeFacet(localFacets, key, val);
					updateFacets(next);
				}}
			/>
		</div>

		<div class="divider my-1 lg:hidden"></div>

		{#snippet bulkToolbar(shown: typeof visibleProducts)}
			<div class="mb-4 max-md:me-4">
				<BulkActionsBar
					products={shown.map(({ product }) => ({
						code: product.code,
						name: product.product_name
					}))}
				/>
			</div>
		{/snippet}

		<!-- Without results on screen, keep an earlier selection visible so it can be copied or cleared -->
		{#if bulkEnabled && $bulkSelection.length > 0 && (isNavigatingToSearch || searchResult.count === 0)}
			{@render bulkToolbar([])}
		{/if}

		{#if isNavigatingToSearch}
			<!-- Product Card Skeleton Loading State during API Call -->
			<div class="my-6 max-md:me-4">
				<div
					class={[
						'grid w-full grid-cols-1 gap-6 sm:grid-cols-2',
						sidebarHidden ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
					]}
				>
					{#each Array(6) as _, index (index)}
						<div
							class="flex h-44 w-full flex-col justify-between rounded-xl border border-base-300 bg-base-100 p-4 shadow-xs"
						>
							<div class="flex gap-4">
								<div class="h-24 w-24 shrink-0 skeleton rounded-lg"></div>
								<div class="flex flex-1 flex-col gap-2.5">
									<div class="h-4 w-3/4 skeleton rounded"></div>
									<div class="h-3 w-1/2 skeleton rounded"></div>
									<div class="h-3 w-1/3 skeleton rounded"></div>
								</div>
							</div>
							<div class="flex items-center justify-between pt-2">
								<div class="h-5 w-16 skeleton rounded-full"></div>
								<div class="h-5 w-20 skeleton rounded-full"></div>
							</div>
						</div>
					{/each}
				</div>
			</div>
		{:else if searchResult.count > 0}
			<div
				class="mb-4 flex flex-wrap items-center justify-between gap-2 max-sm:flex-col max-sm:items-stretch"
			>
				<p class="text-sm text-base-content/70">
					{$_('search.export_csv_page_hint', {
						values: { count: visibleProducts.length },
						default: '{count} products displayed on this page'
					})}
				</p>
				<div class="flex gap-2 max-sm:flex-col">
					<button type="button" class="btn gap-2 btn-soft btn-sm" onclick={shareSearch}>
						<IconMdiShareVariant class="h-5 w-5" aria-hidden="true" />
						{$_('search.share', { default: 'Share' })}
					</button>
					<button
						type="button"
						class="btn gap-2 btn-soft btn-sm max-sm:w-full"
						onclick={handleExportCsv}
						disabled={isExportingCsv}
						aria-busy={isExportingCsv}
					>
						<IconMdiDownload class="h-5 w-5" />
						{isExportingCsv
							? $_('search.export_csv_exporting', { default: 'Exporting…' })
							: $_('search.export_csv', { default: 'Export CSV' })}
					</button>
				</div>
			</div>

			{#if bulkEnabled}
				{@render bulkToolbar(visibleProducts)}
			{/if}

			<div class="max-md:me-4">
				<div
					class={[
						'mt-4 grid w-full grid-cols-1 gap-6 sm:grid-cols-2',
						sidebarHidden ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
					]}
				>
					{#each visibleProducts as { product, scoreData } (product.code)}
						<div class="indicator block w-full">
							{#if $preferences.displayPricesInSearch}
								<span class="indicator-item right-4 z-20 badge badge-sm badge-secondary">
									{$_('search.prices_badge', {
										values: { count: data.prices[product.code] }
									})}
								</span>
							{/if}
							<WcProductCard
								product={data.productCardsByCode[product.code] ?? product}
								personalScore={$personalizedSearch.classifyProductsEnabled ? scoreData : undefined}
							/>
							{#if bulkEnabled}
								<BulkSelectCheckbox code={product.code} name={product.product_name} />
							{/if}
						</div>
					{/each}
				</div>
			</div>
		{:else}
			<div class="flex min-h-[50vh] w-full flex-col items-center justify-center p-4">
				{#if queryIsBarcode}
					<div class="card w-full max-w-lg bg-base-100 shadow-xl">
						<div class="card-body items-center p-8 text-center">
							<div class="mb-4 text-8xl grayscale-[20%]">🔍</div>
							<h1 class="text-3xl font-bold">
								{$_('search.product_not_found', { default: 'No products found' })}
							</h1>
							<p class="py-4 text-sm text-base-content/80 sm:text-base">
								{$_('qr.barcode_scanned_not_found', {
									values: { barcode: cleanedQuery },
									default: `Barcode ${cleanedQuery} was searched, but no product was found in our databases.`
								})}
							</p>
							<div class="mt-4 card-actions flex w-full flex-col gap-3">
								<a
									href={resolve('/products/[barcode]/edit', { barcode: cleanedQuery })}
									class="btn w-full font-bold text-primary-content shadow-md btn-lg btn-primary"
								>
									<span class="text-xl">➕</span>
									{$_('product.add_product', { default: 'Add This Product' })}
								</a>
							</div>
						</div>
					</div>
				{:else}
					<div class="card w-full max-w-lg bg-base-100 shadow-xl">
						<div class="card-body items-center p-8 text-center">
							<div class="mb-4 text-8xl grayscale-[20%]">🔍</div>
							<h1 class="text-3xl font-bold">
								{$_('search.product_not_found', { default: 'No products found' })}
							</h1>
							<p class="py-4 text-sm text-base-content/80 sm:text-base">
								{$_('search.product_not_found_desc', {
									default: "We couldn't find any products matching your search."
								})}
							</p>
							<div class="mt-4 card-actions flex w-full flex-col gap-3">
								<p class="text-xs text-base-content/60">
									{$_('product.edit.add_product_title', { default: 'Add a new product' })}: {$_(
										'search.enter_barcode_below',
										{ default: 'Enter the barcode below.' }
									)}
								</p>
								<form
									onsubmit={(e) => {
										e.preventDefault();
										const barcode = barcodeInput.trim();
										if (/^\d+$/.test(barcode)) {
											goto(`/products/${barcode}/edit`);
										}
									}}
									class="join w-full shadow-sm"
								>
									<input
										type="text"
										placeholder={$_('search.barcode_placeholder', {
											default: 'Barcode (e.g. 1234567890123)'
										})}
										bind:value={barcodeInput}
										class="input-bordered input join-item w-full focus:outline-none"
										required
										pattern="\d+"
										title={$_('search.barcode_validation_title', {
											default: 'Barcode must contain digits only'
										})}
									/>
									<button type="submit" class="btn join-item font-bold btn-primary">
										{$_('search.go', { default: 'Go' })}
									</button>
								</form>
							</div>
						</div>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</div>

<!-- Pagination -->
{#if !isNavigatingToSearch && searchResult.count > 0 && searchResult.page_count > 1}
	<div class="my-8 flex w-full justify-center">
		<Pagination
			page={searchResult.page}
			totalPages={searchResult.page_count}
			pageUrl={getSearchPageUrl}
			onPageChange={navigateToSearchPage}
		/>
	</div>
{/if}

<!-- Sticky SORT & FILTER Footer -->
<SearchOptionsFooter
	onSortOptionSelect={(value) => handleSortChange(value)}
	sortBy={selectedSort.value}
	onFilterClick={() => {
		goto('/facets');
	}}
	{searchResult}
	selectedFacets={localFacets}
	onToggleInclude={(key, val) => {
		const next = toggleIncludeFacet(localFacets, key, val);
		updateFacets(next);
	}}
	onToggleExclude={(key, val) => {
		const next = toggleExcludeFacet(localFacets, key, val);
		updateFacets(next);
	}}
	onAddInclude={(key, val) => {
		const next = addIncludeFacet(localFacets, key, val);
		updateFacets(next);
	}}
	onAddExclude={(key, val) => {
		const next = addExcludeFacet(localFacets, key, val);
		updateFacets(next);
	}}
	onRemoveInclude={(key, val) => {
		const next = removeIncludeFacet(localFacets, key, val);
		updateFacets(next);
	}}
	onRemoveExclude={(key, val) => {
		const next = removeExcludeFacet(localFacets, key, val);
		updateFacets(next);
	}}
/>
