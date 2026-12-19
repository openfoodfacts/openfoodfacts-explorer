<!--
@component
Type values for a tag field, with suggestions from the taxonomy of that field.
Press Enter or a comma (or the add button) to add what was typed; several values can be
pasted at once, separated by commas. Added values are shown as removable badges.
-->
<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import { getTaxonomySuggestions } from '#lib/api/product.js';
	import { parseTagEntries, type BulkTagField } from '#lib/bulkActions.js';

	import IconMdiClose from '@iconify-svelte/mdi/close';
	import IconMdiPlus from '@iconify-svelte/mdi/plus';

	type Props = {
		/** The field whose taxonomy gives the suggestions. */
		field: BulkTagField;
		entries: string[];
		id: string;
		label: string;
		help?: string;
	};
	let { field, entries = $bindable(), id, label, help }: Props = $props();

	const SUGGESTION_DELAY_MS = 250;

	let text = $state('');
	let suggestions = $state<string[]>([]);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function addTyped() {
		const typed = parseTagEntries(text);
		if (typed.length === 0) return;
		entries = parseTagEntries([...entries, ...typed].join('\n'));
		text = '';
		suggestions = [];
	}

	function removeEntry(entry: string) {
		entries = entries.filter((current) => current !== entry);
	}

	function loadSuggestions(term: string) {
		clearTimeout(timer);
		if (term.trim().length < 2) {
			suggestions = [];
			return;
		}
		timer = setTimeout(async () => {
			let found: unknown[] = [];
			try {
				const { data } = await getTaxonomySuggestions(fetch, field, term.trim(), 10);
				found = data?.suggestions ?? [];
			} catch {
				// Suggestions are optional: the moderator can still type the value
			}
			// Ignore an answer for something the moderator is no longer typing
			if (term !== text) return;
			suggestions = found.filter(
				(suggestion): suggestion is string => typeof suggestion === 'string'
			);
		}, SUGGESTION_DELAY_MS);
	}

	$effect(() => () => clearTimeout(timer));
</script>

<div class="flex flex-col gap-1.5">
	<label class="text-sm font-medium" for={id}>{label}</label>
	<div class="join w-full">
		<input
			{id}
			type="text"
			class="input join-item w-full"
			autocomplete="off"
			list={`${id}-suggestions`}
			bind:value={text}
			oninput={() => loadSuggestions(text)}
			onkeydown={(event) => {
				if (event.key === 'Enter' || event.key === ',') {
					event.preventDefault();
					addTyped();
				}
			}}
			aria-describedby={help ? `${id}-help` : undefined}
		/>
		<button
			type="button"
			class="btn join-item btn-outline"
			onclick={addTyped}
			disabled={text.trim() === ''}
		>
			<IconMdiPlus class="h-4 w-4" aria-hidden="true" />
			{$_('bulk.add_value', { default: 'Add' })}
		</button>
	</div>
	<datalist id={`${id}-suggestions`}>
		{#each suggestions as suggestion (suggestion)}
			<option value={suggestion}></option>
		{/each}
	</datalist>
	{#if help}
		<span id={`${id}-help`} class="text-xs text-base-content/70">{help}</span>
	{/if}

	{#if entries.length > 0}
		<ul class="flex flex-wrap gap-1.5" aria-label={label}>
			{#each entries as entry (entry)}
				<li class="badge gap-1 badge-outline">
					{entry}
					<button
						type="button"
						class="cursor-pointer"
						aria-label={$_('bulk.remove_value', {
							values: { value: entry },
							default: 'Remove {value}'
						})}
						onclick={() => removeEntry(entry)}
					>
						<IconMdiClose class="h-3 w-3" aria-hidden="true" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
