<script lang="ts">
	import { resolve } from '#lib/paths.js';
	import type { FolksonomyKey, FolksonomyTag } from '@openfoodfacts/openfoodfacts-nodejs';
	import { createFolksonomyApi, getFolksonomyValues } from '#lib/api/folksonomy.js';
	import { slide } from 'svelte/transition';
	import { userInfo } from '#lib/stores/user.js';
	import { getToastCtx } from '#lib/stores/toasts.js';
	import { _ } from '#lib/i18n/index.js';
	import { removeFolksonomyTag, updateFolksonomyTag } from './folksonomyActions.js';

	const toastCtx = getToastCtx();

	interface Props {
		tags: FolksonomyTag[];
		barcode: string;
		keys: readonly FolksonomyKey[];
	}

	let { tags = $bindable(), barcode, keys }: Props = $props();

	async function refreshTags() {
		const folksonomyApi = createFolksonomyApi(fetch);
		const { data, error } = await folksonomyApi.getProductTags(barcode);
		if (!data) {
			console.error('Failed to fetch tags:', error);
			return;
		}

		tags = data;
	}

	function getFilteredArray<T>(
		arr: readonly T[],
		value: string,
		keyExtractor: (item: T) => string,
		{ excluded = [] }: { excluded?: readonly string[] } = {}
	) {
		if (value === '') {
			return arr;
		}

		const filtered = arr.filter((item) => {
			const key = keyExtractor(item);
			return key.includes(value) && !excluded.includes(key);
		});

		if (filtered.length === 1 && keyExtractor(filtered[0]) === value) {
			// do not show the dropdown
			return null;
		}

		return filtered;
	}

	async function updateTag(newValue: string, idx: number) {
		isLoading = true;
		const oldTag = tags[idx];

		const newTag: FolksonomyTag = {
			...oldTag,
			last_edit: new Date().toISOString(),
			version: (oldTag.version ?? 0) + 1,
			v: newValue
		};

		try {
			const result = await updateFolksonomyTag(newTag, createFolksonomyApi(fetch));
			if (!result.updated) {
				console.error('Failed to update tag', oldTag, 'to', newTag, result.error);
				toastCtx.error(
					$_('product.folksonomy.update_tag_error', { default: 'Failed to update tag' })
				);
				return;
			}

			console.debug('Updated tag', oldTag, 'to', newTag);
			await refreshTags();
		} catch (error) {
			console.error('Failed to update tag', oldTag, 'to', newTag, error);
			toastCtx.error(
				$_('product.folksonomy.update_tag_error', { default: 'Failed to update tag' })
			);
		} finally {
			isLoading = false;
		}
	}

	async function removeTag(tag: FolksonomyTag) {
		if (tag.version == null) {
			toastCtx.error(
				$_('product.folksonomy.remove_tag_missing_version', {
					default: 'Failed to remove tag: missing tag version'
				})
			);
			throw new Error('Tag version is null');
		}
		isLoading = true;
		try {
			console.debug('Removing tag', tag);
			let result;
			try {
				result = await removeFolksonomyTag(tag, createFolksonomyApi(fetch));
			} catch (error) {
				console.error('Failed to remove tag', { tag, error });
				toastCtx.error(
					$_('product.folksonomy.remove_tag_error', { default: 'Failed to remove tag' })
				);
				return;
			}
			if (!result.removed) {
				console.error('Failed to remove tag', { tag, ok: result.error });
				toastCtx.error(
					$_('product.folksonomy.remove_tag_error', { default: 'Failed to remove tag' })
				);
				return;
			}

			tags = tags.filter((t) => t.k !== tag.k);
			console.debug('Removed tag', tag);
			await refreshTags();
		} finally {
			isLoading = false;
		}
	}

	let newKey = $state('');
	let newValue = $state('');

	let possibleValues: { v: string; product_count: number }[] | null = $state(null);

	$effect(() => {
		// when newKey changes, fetch possible values
		const key = newKey;

		debounce(100, () => {
			if (key == '') {
				possibleValues = null;
				return;
			}
			console.debug('Fetching possible values for key:', key);

			getFolksonomyValues(fetch, key).then((values) => {
				console.debug('Possible values for key', key, ':', values);
				possibleValues = values;
			});
		});
	});

	function debounce(delay: number, fn: () => void) {
		let timeoutId: number | undefined;
		(() => {
			if (timeoutId) {
				clearTimeout(timeoutId);
			}
			timeoutId = window.setTimeout(fn, delay);
		})();
	}

	let isLoading: boolean = $state(false);

	async function createNewTag() {
		isLoading = true;
		console.debug('Creating new tag with key:', newKey, 'and value:', newValue);

		if (newKey == '' || newValue == '') {
			isLoading = false;
			throw new Error('New key or value is empty');
		}

		const newTag: FolksonomyTag = {
			k: newKey,
			v: newValue,
			product: barcode,
			version: 1,
			comment: '',
			owner: ''
		};

		const folksonomyApi = createFolksonomyApi(fetch);

		try {
			const error = await folksonomyApi.addTag(newTag);
			if (error) {
				console.error('Failed to add tag', { newTag, error });
				toastCtx.error($_('product.folksonomy.add_tag_error', { default: 'Failed to add tag' }));
				return;
			}
			tags = [...tags, newTag];
			newKey = '';
			newValue = '';
			await refreshTags();
		} catch (error) {
			console.error('Failed to add tag', { newTag, error });
			toastCtx.error($_('product.folksonomy.add_tag_error', { default: 'Failed to add tag' }));
		} finally {
			isLoading = false;
		}
	}

	let filteredKeys = $derived(
		getFilteredArray(keys, newKey, (item) => item.k, { excluded: tags.map((it) => it.k) })
	);

	let filteredValues = $derived.by(() => {
		return possibleValues == null
			? null
			: getFilteredArray(possibleValues, newValue, (item) => item.v);
	});

	let loggedIn = $derived($userInfo != null);
</script>

<table class="table-compact table w-full">
	<thead>
		<tr class="bg-base-200">
			<th>Key</th>
			<th>Value</th>
			<th></th>
		</tr>
	</thead>
	<tbody>
		{#if tags.length === 0}
			<tr>
				<td colspan="3" class="text-center">
					<p class="mb-4">No tags found</p>
					{#if loggedIn}
						<p class="mb-4">You can create a new tag below</p>
					{/if}
				</td>
			</tr>
		{/if}
		{#each tags as tag, i (tag.k)}
			<tr transition:slide>
				<td aria-label="Key">
					<div class="flex w-full">
						<a
							href={resolve('/folksonomy/[key]', { key: tag.k })}
							class="grow link pl-2 font-mono max-sm:w-20"
							type="text"
						>
							{tag.k}
						</a>
					</div>
				</td>
				<td class="flex gap-2" aria-label="Value">
					<textarea
						class="textarea grow break-words whitespace-pre-wrap max-sm:w-20"
						readonly={!loggedIn || isLoading}
						value={tag.v}
						onchange={(e) => updateTag(e.currentTarget.value, i)}></textarea>
				</td>
				{#if loggedIn}
					<td>
						<button
							class="btn btn-error"
							disabled={!loggedIn || isLoading}
							onclick={() => {
								removeTag(tag);
							}}
						>
							Delete
						</button>
					</td>
				{/if}
			</tr>
		{/each}

		{#if loggedIn}
			<tr>
				<td>
					<div class="dropdown dropdown-start dropdown-bottom flex w-full">
						<input
							type="text"
							class="input grow max-sm:w-20"
							placeholder="New key"
							readonly={!loggedIn}
							bind:value={newKey}
						/>

						{#if filteredKeys != null}
							<div class="dropdown-content max-h-52 overflow-y-auto">
								<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
								<ul tabindex="0" class="menu rounded-b-box bg-base-100 p-2 shadow-sm">
									{#if filteredKeys.length === 0}
										<li>No results found</li>
									{:else}
										{#each filteredKeys as key (key)}
											<li>
												<button
													onclick={() => {
														newKey = key.k;
													}}
												>
													{key.k} ({key.count})
												</button>
											</li>
										{/each}
									{/if}
								</ul>
							</div>
						{/if}
					</div>
				</td>
				<td class="flex gap-2">
					<div class="dropdown dropdown-start dropdown-bottom flex w-full">
						<input
							type="text"
							class="input grow max-sm:w-20"
							placeholder="New value"
							readonly={!loggedIn}
							bind:value={newValue}
						/>
						<div class="dropdown-content max-h-52 overflow-y-auto">
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
							{#if filteredValues != null}
								<ul tabindex="0" class="menu rounded-b-box bg-base-100 p-2 shadow-sm">
									{#if filteredValues.length > 0}
										{#each filteredValues as value (value)}
											<li>
												<button
													onclick={() => {
														newValue = value.v;
													}}
												>
													{value.v} ({value.product_count})
												</button>
											</li>
										{/each}
									{:else}
										<li>No results found</li>
									{/if}
								</ul>
							{/if}
						</div>
					</div>
				</td>
				<td>
					<button
						class={['btn btn-primary', { loading: isLoading }]}
						onclick={createNewTag}
						disabled={isLoading || !loggedIn}
						title={!loggedIn
							? 'You must be logged in to create a new tag'
							: isLoading
								? 'Creating...'
								: undefined}
					>
						Create
					</button>
				</td>
			</tr>
		{:else}
			<tr>
				<td colspan="3" class="text-center">
					<p class="mb-4">You must be logged in to create a new tag</p>
					<a href={resolve('settings')} class="btn w-1/4 btn-primary">Login</a>
				</td>
			</tr>
		{/if}
	</tbody>
</table>
