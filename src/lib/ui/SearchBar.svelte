<script lang="ts">
	import { resolve } from '#lib/paths.js';
	import type { AutocompleteOption } from '#lib/api/search.js';
	import { _, getBrowserLocale } from '#lib/i18n/index.js';
	import { getLanguageCode } from '#lib/settings.js';
	import { onDestroy } from 'svelte';
	import { fetchAutocompleteOptions } from './searchbar';

	import IconMdiBarcodeScan from '@iconify-svelte/mdi/barcode-scan';
	import IconMdiClose from '@iconify-svelte/mdi/close';

	let {
		searchQuery = $bindable(''),
		minQueryLength = 3,
		loading = false,
		onSearch
	}: {
		searchQuery?: string;
		minQueryLength?: number;
		loading?: boolean;
		onSearch: (query: string) => void;
	} = $props();

	// null = hidden
	let autocompleteLoading = $state(false);
	let autocompleteList = $state<AutocompleteOption[] | null>(null);
	let highlightedIndex = $state<number | null>(null);
	let inputElement = $state<HTMLInputElement | null>(null);

	// debounce for autocomplete
	let debounceTimeoutId: ReturnType<typeof setTimeout> | undefined;
	const DEBOUNCE_DELAY_MS = 100;

	// used for aborting previously executing autocomplete requests
	let autocompleteAbortController: AbortController | null = null;

	// track request ID to prevent stale results from overwriting newer queries
	let requestId = 0;

	async function fetchAutocomplete(query: string) {
		const currentRequestId = ++requestId;

		autocompleteAbortController?.abort();

		if (query.trim().length < minQueryLength) {
			autocompleteLoading = false;
			autocompleteList = null;
			return;
		}

		autocompleteAbortController = new AbortController();

		const abortingFetch = (input: URL | RequestInfo, init?: RequestInit) => {
			return fetch(input, { ...init, signal: autocompleteAbortController!.signal });
		};

		autocompleteLoading = true;

		try {
			const options = await fetchAutocompleteOptions(
				abortingFetch,
				query,
				getLanguageCode(getBrowserLocale()),
				5
			);

			// Only update if this is still the current request (prevent stale results)
			if (currentRequestId === requestId) {
				autocompleteList = options;
			}
		} catch (e) {
			if (e instanceof Error && e.name !== 'AbortError') {
				console.error('Autocomplete error', e);
			}
		} finally {
			if (currentRequestId === requestId) {
				autocompleteLoading = false;
			}
		}
	}

	function debouncedFetchAutocomplete(query: string) {
		clearTimeout(debounceTimeoutId);
		debounceTimeoutId = setTimeout(() => fetchAutocomplete(query), DEBOUNCE_DELAY_MS);
	}

	onDestroy(() => {
		clearTimeout(debounceTimeoutId);
		autocompleteAbortController?.abort();
	});

	function handleClear() {
		searchQuery = '';
		autocompleteList = null;
		highlightedIndex = null;
		autocompleteLoading = false;
		clearTimeout(debounceTimeoutId);
		autocompleteAbortController?.abort();
		requestId++;
		inputElement?.focus();
	}

	function handleEnter() {
		if (searchQuery.trim() !== '') {
			onSearch?.(searchQuery);
		}
	}

	function handleSelect(item: AutocompleteOption) {
		searchQuery = item.text;
		onSearch?.(item.text);
	}

	function getLocalizedTaxonomyName(taxonomyName: string): string {
		const key = `product.edit.${taxonomyName}`;
		return $_(key, { default: taxonomyName });
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (loading) return; // prevent interactions while loading

		if (e.key === 'ArrowDown') {
			e.preventDefault();
			if (autocompleteList == null || autocompleteList.length === 0) return;

			if (highlightedIndex === null || highlightedIndex === autocompleteList.length - 1) {
				highlightedIndex = 0;
			} else {
				highlightedIndex = highlightedIndex + 1;
			}
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			if (autocompleteList == null || autocompleteList.length === 0) return;

			if (highlightedIndex === null || highlightedIndex === 0) {
				highlightedIndex = autocompleteList.length - 1;
			} else {
				highlightedIndex = highlightedIndex - 1;
			}
		} else if (e.key === 'Enter') {
			if (highlightedIndex !== null && autocompleteList !== null) {
				e.preventDefault();
				handleSelect(autocompleteList[highlightedIndex]);
				highlightedIndex = null;
			} else if (searchQuery.trim() !== '') {
				e.preventDefault();
				onSearch?.(searchQuery);
			}
		} else if (e.key === 'Escape') {
			highlightedIndex = null;
			autocompleteList = null;
		}
	}
</script>

<div class="form-control">
	<div class="flex w-full items-center gap-2">
		<div class="dropdown dropdown-center dropdown-bottom join min-w-0 flex-1 md:w-98 md:flex-none">
			<input
				bind:this={inputElement}
				type="text"
				bind:value={searchQuery}
				class="input-bordered input join-item w-full"
				placeholder={$_('search.placeholder')}
				disabled={loading}
				aria-label={$_('search.placeholder')}
				onkeydown={handleKeyDown}
				oninput={() => {
					debouncedFetchAutocomplete(searchQuery);
					highlightedIndex = null;
				}}
				onfocus={() => {
					if (searchQuery.trim().length >= minQueryLength) {
						fetchAutocomplete(searchQuery);
					}
				}}
			/>
			{#if autocompleteLoading || autocompleteList != null}
				<div
					class="menu dropdown-content z-1 mt-1 w-full min-w-0 rounded-box bg-base-100 p-2 shadow-sm"
				>
					{#if autocompleteList == null && autocompleteLoading}
						<div class="flex justify-center">
							<span class="loading loading-lg loading-spinner"></span>
						</div>
					{:else if autocompleteList == null || autocompleteList.length === 0}
						<div class="flex justify-center">
							<span class="text-sm text-base-content">{$_('search.no_results')}</span>
						</div>
					{:else}
						<ul>
							{#each autocompleteList as item, i (item.id)}
								<li>
									<button
										onmousedown={() => handleSelect(item)}
										class={{ 'bg-base-300': highlightedIndex === i }}
									>
										<div class="flex flex-col gap-1">
											<p class="">{item.text}</p>
											<p class=" text-xs text-base-content">
												{getLocalizedTaxonomyName(item.taxonomy_name)}
											</p>
										</div>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/if}
			{#if searchQuery}
				<button
					type="button"
					class="btn join-item btn-ghost"
					aria-label={$_('search.clear_search')}
					title={$_('search.clear_search')}
					disabled={loading}
					onclick={handleClear}
				>
					<IconMdiClose class="h-5 w-5" />
				</button>
			{/if}
			<button
				class={['btn join-item px-10 btn-secondary', { 'btn-loading': loading }]}
				onclick={handleEnter}
				disabled={searchQuery == null || searchQuery.trim() === '' || loading}
			>
				{#if loading}
					<span class="loading loading-spinner"></span>
				{:else}
					<span>{$_('search.go')}</span>
				{/if}
			</button>
		</div>
		<a
			href={resolve('scan')}
			title={$_('search.scan')}
			aria-label={$_('search.scan')}
			class="btn join-item text-lg btn-secondary"
		>
			<IconMdiBarcodeScan class="h-6 w-6" />
		</a>
	</div>
</div>
