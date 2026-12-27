<script lang="ts">
	import { resolve } from '#lib/paths.js';
	import { onMount } from 'svelte';
	import { fly, fade } from 'svelte/transition';

	import IconMdiMagnify from '@iconify-svelte/mdi/magnify';
	import IconMdiInformationOutline from '@iconify-svelte/mdi/information-outline';
	import IconMdiChevronUp from '@iconify-svelte/mdi/chevron-up';
	import IconMdiChevronDown from '@iconify-svelte/mdi/chevron-down';

	import type { FolksonomyKey } from '@openfoodfacts/openfoodfacts-nodejs';
	import { _ } from '#lib/i18n/index.js';

	import { sortKeys, type SortOrder } from './sortKeys.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let sortOrder = $state<SortOrder>('name');
	let sortedTags = $derived(sortKeys(data.keys ?? [], sortOrder));

	// Search functionality
	let searchQuery = $state('');
	let filteredTags = $derived.by(() => {
		return searchQuery != null && searchQuery !== ''
			? sortedTags.filter((key) => key.k.toLowerCase().includes(searchQuery.toLowerCase()))
			: sortedTags;
	});

	// Grouping functionality
	function getKeyPrefix(key: string): string {
		// Extract the first part of the key before a colon
		const match = key.match(/^([^:]+)/);
		return match != null ? match[0] : 'other';
	}

	// Create a function to get the grouped tags to use in derived
	function getGroupedTags(tags: FolksonomyKey[]): [string, FolksonomyKey[]][] {
		const groups = Map.groupBy(tags, (key) => getKeyPrefix(key.k));

		// Sort groups by name
		return [...groups].sort(([a], [b]) => a.localeCompare(b));
	}

	// Fix the typing for groupedTags to be the actual grouped array
	let groupedTags = $derived(getGroupedTags(filteredTags));

	// UI state
	let expandedGroups: Record<string, boolean> = $state({});

	function toggleGroup(group: string) {
		expandedGroups[group] = !expandedGroups[group];
		expandedGroups = { ...expandedGroups }; // Trigger reactivity
	}

	// Handle keyboard events for group headers
	function handleGroupKeyDown(event: KeyboardEvent, group: string) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			toggleGroup(group);
		}
	}

	// Initialize all groups as expanded
	onMount(() => {
		// Fix: use the computed value, not the function
		for (const [group] of groupedTags) {
			expandedGroups[group] = true;
		}
		expandedGroups = { ...expandedGroups };
	});

	// Calculate key usage metrics for visual representation with safe default values
	const maxCount = $derived(
		data.keys != null && data.keys.length > 0
			? Math.max(...data.keys.map((k) => k?.count || 0), 1)
			: 1
	);

	const maxValues = $derived(
		data.keys != null && data.keys.length > 0
			? Math.max(...data.keys.map((k) => k?.values || 0), 1)
			: 1
	);

	function getUsagePercent(count: number | null | undefined): number {
		return Math.ceil(((count || 0) / maxCount) * 100);
	}

	function getValuesPercent(values: number): number {
		return Math.ceil(((values || 0) / maxValues) * 100);
	}

	function getColorClass(percent: number): string {
		if (percent > 75) return 'badge-primary';
		if (percent > 50) return 'badge-secondary';
		if (percent > 25) return 'badge-accent';
		return 'badge-ghost';
	}
</script>

<div class="folksonomy-container flex flex-col gap-6 sm:p-4" transition:fade={{ duration: 500 }}>
	{#snippet headerSection()}
		<div class="header-section mb-2">
			<h1 class="mb-4 text-3xl font-bold text-primary">
				{$_('folksonomy.title')}
				<span class="text-base font-normal opacity-70">{$_('folksonomy.subtitle')}</span>
			</h1>

			<p class="mb-4 max-w-2xl text-sm opacity-75">
				{$_('folksonomy.description')}
			</p>

			<div class="search-section mb-6">
				<div class="form-control">
					<div class="join w-full max-w-md">
						<input
							type="text"
							placeholder={$_('folksonomy.search_placeholder')}
							class="input-bordered input join-item w-full"
							bind:value={searchQuery}
							transition:fade={{ duration: 200 }}
						/>
						<button class="btn join-item btn-square" aria-label={$_('search.button')}>
							<IconMdiMagnify class="h-6 w-6" />
						</button>
					</div>
				</div>

				<label class="mt-3 flex flex-wrap items-center gap-2 text-sm">
					{$_('folksonomy.sort_by', { default: 'Sort by' })}
					<select class="select w-full sm:w-auto" bind:value={sortOrder}>
						<option value="name">
							{$_('folksonomy.sort_name', { default: 'Name (grouped)' })}
						</option>
						<option value="count">{$_('folksonomy.sort_count', { default: 'Most used' })}</option>
						<option value="values">
							{$_('folksonomy.sort_values', { default: 'Most distinct values' })}
						</option>
					</select>
				</label>

				<div class="mt-2 text-sm">
					{filteredTags.length}
					{filteredTags.length === 1 ? $_('folksonomy.key_found') : $_('folksonomy.keys_found')}
					{#if searchQuery != null && searchQuery !== ''}
						{$_('folksonomy.for')} "<span class="font-medium">{searchQuery}</span>"
					{/if}
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet emptyState(message: string)}
		<div class="alert alert-info" transition:fade>
			<IconMdiInformationOutline class="h-6 w-6 shrink-0 stroke-current" />
			<span>{message}</span>
		</div>
	{/snippet}

	{#snippet keyCard(key: FolksonomyKey)}
		<div
			class="key-card rounded-lg border border-base-300 bg-base-100 p-3 transition-all duration-300 hover:shadow-lg"
		>
			<a
				href={resolve('/folksonomy/[key]', { key: key.k })}
				class="flex h-full flex-col font-mono transition-colors hover:text-primary"
			>
				<div class="mb-2 flex items-start justify-between gap-2">
					<span class="text-sm break-all md:text-base" title={key.k}>{key.k}</span>
					<div class="flex gap-1">
						{#if key.count != null && key.count > 0}
							{const usagePercent = $derived(getUsagePercent(key.count))}
							<div
								class={[
									'badge badge-sm',
									{
										'badge-primary': usagePercent > 75,
										'badge-secondary': usagePercent > 50 && usagePercent <= 75,
										'badge-accent': usagePercent > 25 && usagePercent <= 50,
										'badge-ghost': usagePercent <= 25
									}
								]}
								title={$_('folksonomy.badge_products', {
									values: { count: key.count, percent: usagePercent }
								})}
							>
								{key.count}
							</div>
						{/if}
						{#if key.values != null && key.values > 0}
							<div
								class="badge badge-sm {getColorClass(getValuesPercent(key.values))}"
								title={$_('folksonomy.badge_values', { values: { values: key.values } })}
							>
								{key.values}
							</div>
						{/if}
					</div>
				</div>
				{#if key.count != null && key.count > 0}
					<div
						class="h-1 w-full overflow-hidden rounded-full bg-base-300"
						title={$_('folksonomy.progress_bar', {
							values: { percent: getUsagePercent(key.count) }
						})}
					>
						<div
							class="h-full rounded-full bg-primary"
							style="width: {getUsagePercent(key.count)}%"
						></div>
					</div>
				{/if}
			</a>
		</div>
	{/snippet}

	{#snippet groupHeader(group: string, keys: FolksonomyKey[])}
		<div
			class="group-header flex cursor-pointer items-center justify-between p-3 font-semibold sm:text-lg"
			role="button"
			tabindex="0"
			aria-expanded={expandedGroups[group] ? 'true' : 'false'}
			onclick={() => toggleGroup(group)}
			onkeydown={(e) => handleGroupKeyDown(e, group)}
		>
			<div class="flex items-center gap-2">
				<span class="break-all">{group}</span>
				<div class="badge">{keys.length}</div>
			</div>
			<button class="btn btn-circle btn-sm" aria-hidden="true">
				{#if expandedGroups[group]}
					<IconMdiChevronUp class="h-6 w-6" />
				{:else}
					<IconMdiChevronDown class="h-6 w-6" />
				{/if}
			</button>
		</div>
	{/snippet}

	{#snippet keyGrid(keys: FolksonomyKey[])}
		<div class="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
			{#each keys as key (key)}
				{@render keyCard(key)}
			{/each}
		</div>
	{/snippet}

	{#snippet groupContent(group: string, keys: FolksonomyKey[])}
		{#if expandedGroups[group]}
			<div class="group-keys card-body p-4 pt-0" transition:fade={{ duration: 200 }}>
				{@render keyGrid(keys)}
			</div>
		{/if}
	{/snippet}

	{@render headerSection()}

	{#if data.keys == null || data.keys.length === 0}
		{@render emptyState($_('folksonomy.no_keys_available'))}
	{:else if filteredTags.length === 0}
		{@render emptyState($_('folksonomy.no_keys_found'))}
	{:else}
		<div class="mb-4 rounded-lg bg-base-200 p-3 text-sm opacity-75">
			<h3 class="mb-1 font-semibold">{$_('folksonomy.key_visualization_guide.title')}</h3>
			<ul class="ml-4 list-disc">
				<li>
					{$_('folksonomy.key_visualization_guide.badge_products_start')}
					<span class="mr-1 ml-1 badge badge-sm">123</span>
					{$_('folksonomy.key_visualization_guide.badge_products_end')}
				</li>
				<li>
					{$_('folksonomy.key_visualization_guide.badge_values_start')}
					<span class="mr-1 ml-1 badge badge-sm badge-accent">45</span>
					{$_('folksonomy.key_visualization_guide.badge_values_end')}
				</li>
				<li>
					{$_('folksonomy.key_visualization_guide.progress_bar')}
				</li>
			</ul>
		</div>

		<div class="keys-container">
			{#if sortOrder === 'name'}
				{#each groupedTags as [group, keys] (group)}
					<div
						class="group-container card mb-4 bg-base-200 shadow-md"
						transition:fly={{ y: 20, duration: 300 }}
					>
						{@render groupHeader(group, keys)}
						{@render groupContent(group, keys)}
					</div>
				{/each}
			{:else}
				{@render keyGrid(filteredTags)}
			{/if}
		</div>
	{/if}
</div>

<style>
	.key-card:hover {
		transform: translateY(-2px);
	}
</style>
