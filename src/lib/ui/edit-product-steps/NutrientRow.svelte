<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';

	type Props = {
		id: string;
		label: string;
		value: string | number;
		oninput: (e: Event) => void;
		class?: ClassValue;
		/** Warnings and help shown next to the label */
		hints?: Snippet;
		/** The unit of the value, or a control to choose it */
		unit: Snippet;
	};

	let { id, label, value, oninput, class: className, hints, unit }: Props = $props();
</script>

<label class={['input h-auto min-h-10 w-full', className]}>
	<span
		class="label h-auto w-24 shrink-0 justify-start pr-1 min-[390px]:w-37 sm:w-40 sm:pr-3 md:w-60"
	>
		<span class="flex min-w-0 grow items-center gap-1 sm:gap-2">
			<span
				class="min-w-0 leading-tight break-words hyphens-auto whitespace-normal sm:truncate"
				title={label}
			>
				{label}
			</span>
		</span>
		{@render hints?.()}
	</span>

	<input
		id={`${id}-input`}
		class="min-w-0 flex-1"
		type="number"
		{value}
		{oninput}
		placeholder="0.0"
		step="0.1"
		min="0"
	/>
	<span class="label shrink-0">
		{@render unit()}
	</span>
</label>
