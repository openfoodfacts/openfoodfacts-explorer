<!--
@component
Bulk edit of the selected products, one request at a time, like the OFFMassUpdate extension.
The moderator picks a field, then adds values to it (categories, labels, stores…) or adds a
Folksonomy property. Every action only adds data: existing values are kept.
Steps: choose the field and values, check the preview, confirm, watch progress, read the results.
-->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import { _ } from '#lib/i18n/index.js';
	import { addToTagField } from '#lib/api/product.js';
	import {
		addFolksonomyProperty,
		getFolksonomyKeys,
		getFolksonomyValues
	} from '#lib/api/folksonomy.js';
	import {
		BULK_FIELDS,
		BULK_REQUEST_DELAY_MS,
		runSequentially,
		type BulkField,
		type BulkItemResult
	} from '#lib/bulkActions.js';
	import { getLanguageCode, preferences } from '#lib/settings.js';
	import { bulkEditDraft, normalizeBulkEditDraft } from '#lib/stores/bulkEditDraftStore.js';
	import { bulkSelection, type BulkSelectionItem } from '#lib/stores/bulkSelectionStore.js';
	import BulkTagEntriesInput from './BulkTagEntriesInput.svelte';

	import IconMdiAlert from '@iconify-svelte/mdi/alert';
	import IconMdiCheckCircle from '@iconify-svelte/mdi/check-circle';
	import IconMdiCloseCircle from '@iconify-svelte/mdi/close-circle';

	type Step = 'edit' | 'confirm' | 'running' | 'done';

	const initial = normalizeBulkEditDraft($bulkEditDraft);

	let dialogEl: HTMLDialogElement | null = $state(null);
	let step = $state<Step>('edit');
	let field = $state<BulkField>(initial.field);
	let entries = $state<string[]>(initial.entries);
	let folksonomyKey = $state(initial.folksonomyKey);
	let folksonomyValue = $state(initial.folksonomyValue);
	let comment = $state('');
	let folksonomyKeys = $state<string[]>([]);
	/** Not reactive on purpose: an empty or failed answer must not trigger another request. */
	let folksonomyKeysRequested = false;
	let folksonomyValues = $state<string[]>([]);
	/** The products being edited, frozen when the moderator confirms. */
	let targets = $state<BulkSelectionItem[]>([]);
	let results = $state<BulkItemResult[]>([]);
	let abortController: AbortController | null = null;

	const tagsLc = $derived(getLanguageCode($preferences.locale));
	const isFolksonomy = $derived(field === 'folksonomy');
	const ready = $derived(
		$bulkSelection.length > 0 &&
			(isFolksonomy
				? folksonomyKey.trim() !== '' && folksonomyValue.trim() !== ''
				: entries.length > 0)
	);
	const succeeded = $derived(results.filter((result) => result.ok));
	const failed = $derived(results.filter((result) => !result.ok));
	const namesByCode = $derived(new Map(targets.map((item) => [item.code, item.name])));
	/** What will be added, as shown in the preview and the default edit comment. */
	const summary = $derived(
		isFolksonomy ? [`${folksonomyKey.trim()} = ${folksonomyValue.trim()}`] : entries
	);

	// Remember the choices for the next time, as the extension does.
	$effect(() => {
		bulkEditDraft.set({ field, entries, folksonomyKey, folksonomyValue });
	});

	// Folksonomy keys, for autocomplete, loaded once, the first time the field is chosen.
	// After a failure, choosing the field again retries.
	$effect(() => {
		if (!isFolksonomy || folksonomyKeysRequested) return;
		folksonomyKeysRequested = true;
		getFolksonomyKeys(fetch)
			.then((keys) => (folksonomyKeys = keys))
			.catch(() => (folksonomyKeysRequested = false));
	});

	// Known values of the chosen key, for autocomplete.
	$effect(() => {
		const key = folksonomyKey.trim();
		if (!isFolksonomy || key === '') {
			folksonomyValues = [];
			return;
		}
		let cancelled = false;
		const timer = setTimeout(async () => {
			try {
				const values = await getFolksonomyValues(fetch, key);
				if (!cancelled) folksonomyValues = values.map((value) => value.v);
			} catch {
				// Suggestions are optional: the moderator can still type a value
				if (!cancelled) folksonomyValues = [];
			}
		}, 300);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	});

	function fieldLabel(value: BulkField): string {
		switch (value) {
			case 'packaging':
				return $_('bulk.field.packaging', { default: 'Packaging' });
			case 'brands':
				return $_('bulk.field.brands', { default: 'Brands' });
			case 'categories':
				return $_('bulk.field.categories', { default: 'Categories' });
			case 'labels':
				return $_('bulk.field.labels', { default: 'Labels, certifications, awards' });
			case 'origins':
				return $_('bulk.field.origins', { default: 'Origins of ingredients' });
			case 'manufacturing_places':
				return $_('bulk.field.manufacturing_places', { default: 'Manufacturing places' });
			case 'purchase_places':
				return $_('bulk.field.purchase_places', { default: 'Purchase places' });
			case 'stores':
				return $_('bulk.field.stores', { default: 'Stores' });
			case 'countries':
				return $_('bulk.field.countries', { default: 'Countries where sold' });
			case 'folksonomy':
				return $_('bulk.field.folksonomy', { default: 'Folksonomy property' });
		}
	}

	export function open() {
		step = 'edit';
		results = [];
		dialogEl?.showModal();
	}

	function close() {
		if (step === 'running') return;
		dialogEl?.close();
	}

	function goToConfirm() {
		if (!ready) return;
		targets = [...$bulkSelection];
		step = 'confirm';
	}

	async function run() {
		step = 'running';
		results = [];
		abortController = new AbortController();

		const chosenField = field;
		const values = [...entries];
		const key = folksonomyKey.trim();
		const value = folksonomyValue.trim();
		const editComment = `[Explorer bulk] ${
			comment.trim() ||
			$_('bulk.default_comment', {
				values: { field: fieldLabel(chosenField), values: summary.join(', ') },
				default: 'Bulk add to {field}: {values}'
			})
		}`;

		await runSequentially(
			targets.map((item) => item.code),
			(code) =>
				chosenField === 'folksonomy'
					? addFolksonomyProperty(fetch, code, key, value, editComment)
					: addToTagField(fetch, code, chosenField, values, tagsLc, editComment),
			{
				signal: abortController.signal,
				onProgress: (progress) => {
					results = progress;
				}
			}
		);

		abortController = null;
		step = 'done';
	}

	function stop() {
		abortController?.abort();
	}

	// Leaving the page (e.g. with the browser's Back button) during a run unmounts the dialog:
	// stop there, so no edit is sent that the moderator can no longer follow or stop.
	// The request in progress still finishes, as with the stop button.
	onDestroy(stop);

	function unselectSucceeded() {
		bulkSelection.remove(succeeded.map((result) => result.code));
	}
</script>

<dialog
	bind:this={dialogEl}
	class="modal modal-bottom sm:modal-middle"
	aria-labelledby="bulk-edit-title"
	oncancel={(e) => {
		// Escape must not hide the dialog while requests are being sent.
		if (step === 'running') e.preventDefault();
	}}
>
	<div class="modal-box flex flex-col gap-4">
		<h3 id="bulk-edit-title" class="text-lg font-bold">
			{$_('bulk.edit_title', { default: 'Edit the selected products' })}
		</h3>

		{#if step === 'edit'}
			<p class="text-sm text-base-content/75">
				{$_('bulk.edit_desc', {
					values: { count: $bulkSelection.length },
					default:
						'The values will be added to {count, plural, one {# product} other {# products}}. Existing values are kept.'
				})}
			</p>

			<label class="flex flex-col gap-1.5" for="bulk-field-select">
				<span class="text-sm font-medium">
					{$_('bulk.field_label', { default: 'Field to update' })}
				</span>
				<select id="bulk-field-select" class="select w-full" bind:value={field}>
					{#each BULK_FIELDS as option (option)}
						<option value={option}>{fieldLabel(option)}</option>
					{/each}
				</select>
			</label>

			{#if field === 'folksonomy'}
				<div class="grid gap-3 sm:grid-cols-2">
					<label class="flex flex-col gap-1.5" for="bulk-folksonomy-key">
						<span class="text-sm font-medium">
							{$_('bulk.folksonomy_key', { default: 'Property key' })}
						</span>
						<input
							id="bulk-folksonomy-key"
							type="text"
							class="input w-full"
							autocomplete="off"
							list="bulk-folksonomy-keys"
							bind:value={folksonomyKey}
						/>
					</label>
					<label class="flex flex-col gap-1.5" for="bulk-folksonomy-value">
						<span class="text-sm font-medium">
							{$_('bulk.folksonomy_value', { default: 'Property value' })}
						</span>
						<input
							id="bulk-folksonomy-value"
							type="text"
							class="input w-full"
							autocomplete="off"
							list="bulk-folksonomy-values"
							bind:value={folksonomyValue}
						/>
					</label>
				</div>
				<datalist id="bulk-folksonomy-keys">
					{#each folksonomyKeys as key (key)}
						<option value={key}></option>
					{/each}
				</datalist>
				<datalist id="bulk-folksonomy-values">
					{#each folksonomyValues as value (value)}
						<option {value}></option>
					{/each}
				</datalist>
				<p class="text-xs text-base-content/70">
					{$_('bulk.folksonomy_help', {
						default:
							'Products that already have a value for this key keep it, and are reported as failures.'
					})}
				</p>
			{:else}
				{#key field}
					<BulkTagEntriesInput
						{field}
						bind:entries
						id="bulk-values-input"
						label={$_('bulk.values_label', {
							values: { field: fieldLabel(field) },
							default: 'Values to add to {field}'
						})}
						help={$_('bulk.values_help', {
							values: { lang: tagsLc },
							default:
								'Press Enter or a comma after each value. Values without a language prefix are read as "{lang}".'
						})}
					/>
				{/key}
			{/if}

			<label class="flex flex-col gap-1.5" for="bulk-comment-input">
				<span class="text-sm font-medium">
					{$_('bulk.comment_label', { default: 'Edit comment (optional)' })}
				</span>
				<input id="bulk-comment-input" type="text" class="input w-full" bind:value={comment} />
			</label>

			<div class="modal-action">
				<button type="button" class="btn btn-outline" onclick={close}>
					{$_('common.cancel', { default: 'Cancel' })}
				</button>
				<button type="button" class="btn btn-primary" onclick={goToConfirm} disabled={!ready}>
					{$_('bulk.review', { default: 'Review changes' })}
				</button>
			</div>
		{:else if step === 'confirm'}
			<div role="alert" class="alert alert-warning">
				<IconMdiAlert class="h-5 w-5" aria-hidden="true" />
				<span>
					{$_('bulk.confirm_warning', {
						values: { count: targets.length },
						default:
							'You are about to edit {count, plural, one {# product} other {# products}}. Requests are sent one per second.'
					})}
				</span>
			</div>

			<div>
				<p class="mb-1 text-sm font-medium">
					{$_('bulk.values_preview', {
						values: { field: fieldLabel(field) },
						default: 'To add to {field}'
					})}
				</p>
				<ul class="flex flex-wrap gap-1.5">
					{#each summary as item (item)}
						<li class="badge badge-outline">{item}</li>
					{/each}
				</ul>
			</div>

			<div>
				<p class="mb-1 text-sm font-medium">
					{$_('bulk.products_preview', { default: 'Products' })}
				</p>
				<ul class="max-h-48 overflow-y-auto rounded-box bg-base-200 p-2 font-mono text-sm">
					{#each targets as item (item.code)}
						<li>{item.code}{item.name ? ` · ${item.name}` : ''}</li>
					{/each}
				</ul>
			</div>

			<div class="modal-action">
				<button type="button" class="btn btn-outline" onclick={() => (step = 'edit')}>
					{$_('common.back', { default: 'Back' })}
				</button>
				<button type="button" class="btn btn-primary" onclick={run}>
					{$_('bulk.confirm', {
						values: { count: targets.length },
						default: 'Edit {count, plural, one {# product} other {# products}}'
					})}
				</button>
			</div>
		{:else}
			<div class="flex flex-col gap-1">
				<progress
					class="progress w-full progress-primary"
					value={results.length}
					max={targets.length}
					aria-label={$_('bulk.progress_label', { default: 'Bulk edit progress' })}
				></progress>
				<p class="text-sm" aria-live="polite">
					{$_('bulk.progress', {
						values: {
							done: results.length,
							total: targets.length,
							succeeded: succeeded.length,
							failed: failed.length
						},
						default: '{done} / {total} done: {succeeded} succeeded, {failed} failed'
					})}
				</p>
				{#if step === 'running'}
					<p class="text-xs text-base-content/70">
						{$_('bulk.rate_limit_note', {
							values: { seconds: BULK_REQUEST_DELAY_MS / 1000 },
							default: 'One request every {seconds} s. Keep this dialog open until it ends.'
						})}
					</p>
				{/if}
			</div>

			{#if results.length > 0}
				<ul class="max-h-56 overflow-y-auto rounded-box bg-base-200 p-2 text-sm">
					{#each results as result (result.code)}
						<li class="flex items-start gap-2 py-0.5">
							{#if result.ok}
								<IconMdiCheckCircle
									class="mt-0.5 h-4 w-4 shrink-0 text-success"
									aria-hidden="true"
								/>
								<span class="sr-only">{$_('bulk.result_ok', { default: 'Succeeded:' })}</span>
							{:else}
								<IconMdiCloseCircle class="mt-0.5 h-4 w-4 shrink-0 text-error" aria-hidden="true" />
								<span class="sr-only">{$_('bulk.result_failed', { default: 'Failed:' })}</span>
							{/if}
							<span class="font-mono">{result.code}</span>
							<span class="min-w-0 break-words text-base-content/70">
								{#if !result.ok}
									{$_('bulk.not_updated', { default: 'Not updated.' })}
									<span class="block font-mono text-xs">{result.error}</span>
								{:else if namesByCode.get(result.code)}
									{namesByCode.get(result.code)}
								{/if}
							</span>
						</li>
					{/each}
				</ul>
			{/if}

			<div class="modal-action">
				{#if step === 'running'}
					<button type="button" class="btn btn-outline" onclick={stop}>
						{$_('bulk.stop', { default: 'Stop after the current product' })}
					</button>
				{:else}
					{#if succeeded.length > 0}
						<button type="button" class="btn btn-outline" onclick={unselectSucceeded}>
							{$_('bulk.unselect_succeeded', { default: 'Unselect updated products' })}
						</button>
					{/if}
					<button type="button" class="btn btn-primary" onclick={close}>
						{$_('bulk.close', { default: 'Close' })}
					</button>
				{/if}
			</div>
		{/if}
	</div>
	<form method="dialog" class="modal-backdrop">
		<button disabled={step === 'running'}>{$_('common.close', { default: 'Close' })}</button>
	</form>
</dialog>
