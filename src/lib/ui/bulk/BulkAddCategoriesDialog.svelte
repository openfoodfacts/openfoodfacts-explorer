<!--
@component
Adds categories to every selected product, one request at a time.
Steps: type the categories, check the preview, confirm, watch progress, read the results.
Existing categories are kept: see `addCategoriesV3`.
-->
<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import { addCategoriesV3 } from '#lib/api/product.js';
	import {
		BULK_REQUEST_DELAY_MS,
		parseTagEntries,
		runSequentially,
		type BulkItemResult
	} from '#lib/bulkActions.js';
	import { getLanguageCode, preferences } from '#lib/settings.js';
	import { bulkSelection, type BulkSelectionItem } from '#lib/stores/bulkSelectionStore.js';

	import IconMdiAlert from '@iconify-svelte/mdi/alert';
	import IconMdiCheckCircle from '@iconify-svelte/mdi/check-circle';
	import IconMdiCloseCircle from '@iconify-svelte/mdi/close-circle';

	type Step = 'edit' | 'confirm' | 'running' | 'done';

	let dialogEl: HTMLDialogElement | null = $state(null);
	let step = $state<Step>('edit');
	let input = $state('');
	let comment = $state('');
	/** The products being edited, frozen when the moderator confirms. */
	let targets = $state<BulkSelectionItem[]>([]);
	let results = $state<BulkItemResult[]>([]);
	let abortController: AbortController | null = null;

	const categories = $derived(parseTagEntries(input));
	const tagsLc = $derived(getLanguageCode($preferences.locale));
	const succeeded = $derived(results.filter((result) => result.ok));
	const failed = $derived(results.filter((result) => !result.ok));
	const namesByCode = $derived(new Map(targets.map((item) => [item.code, item.name])));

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
		if (categories.length === 0 || $bulkSelection.length === 0) return;
		targets = [...$bulkSelection];
		step = 'confirm';
	}

	async function run() {
		step = 'running';
		results = [];
		abortController = new AbortController();

		const entries = [...categories];
		const editComment =
			comment.trim() ||
			$_('bulk.default_comment', {
				values: { categories: entries.join(', ') },
				default: 'Bulk add categories: {categories}'
			});

		await runSequentially(
			targets.map((item) => item.code),
			(code) => addCategoriesV3(fetch, code, entries, tagsLc, `[Explorer bulk] ${editComment}`),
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

	function unselectSucceeded() {
		bulkSelection.remove(succeeded.map((result) => result.code));
	}
</script>

<dialog
	bind:this={dialogEl}
	class="modal modal-bottom sm:modal-middle"
	aria-labelledby="bulk-add-categories-title"
	oncancel={(e) => {
		// Escape must not hide the dialog while requests are being sent.
		if (step === 'running') e.preventDefault();
	}}
>
	<div class="modal-box flex flex-col gap-4">
		<h3 id="bulk-add-categories-title" class="text-lg font-bold">
			{$_('bulk.add_categories_title', { default: 'Add categories to selected products' })}
		</h3>

		{#if step === 'edit'}
			<p class="text-sm text-base-content/75">
				{$_('bulk.add_categories_desc', {
					values: { count: $bulkSelection.length },
					default:
						'The categories will be added to {count, plural, one {# product} other {# products}}. Existing categories are kept.'
				})}
			</p>

			<label class="flex flex-col gap-1.5" for="bulk-categories-input">
				<span class="text-sm font-medium">
					{$_('bulk.categories_label', { default: 'Categories to add' })}
				</span>
				<textarea
					id="bulk-categories-input"
					class="textarea w-full"
					rows="3"
					bind:value={input}
					placeholder={$_('bulk.categories_placeholder', {
						default: 'e.g. en:green-teas, Herbal teas'
					})}></textarea>
				<span class="text-xs text-base-content/70">
					{$_('bulk.categories_help', {
						values: { lang: tagsLc },
						default:
							'Separate categories with commas or new lines. Names without a language prefix are read as "{lang}".'
					})}
				</span>
			</label>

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
				<button
					type="button"
					class="btn btn-primary"
					onclick={goToConfirm}
					disabled={categories.length === 0 || $bulkSelection.length === 0}
				>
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
					{$_('bulk.categories_preview', { default: 'Categories to add' })}
				</p>
				<ul class="flex flex-wrap gap-1.5">
					{#each categories as category (category)}
						<li class="badge badge-outline">{category}</li>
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
						default: 'Add to {count, plural, one {# product} other {# products}}'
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
									{result.error}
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
