<script lang="ts">
	import type { ClassValue } from 'svelte/elements';

	type Props = {
		id?: string;
		fallback?: string;
		class?: ClassValue;
	};

	let { id, fallback, class: className }: Props = $props();

	const ICONS = import.meta.glob<string>('../assets/attribute-icons/*.svg', {
		eager: true,
		query: '?url',
		import: 'default'
	});

	let icon = $derived(ICONS[`../assets/attribute-icons/${id}.svg`]);
</script>

{#if icon}
	<span
		class={['flex shrink-0 items-center justify-center rounded-full bg-current', className]}
		aria-hidden="true"
	>
		<img src={icon} alt="" class="h-3/5 w-3/5 object-contain invert dark:invert-0" />
	</span>
{:else if fallback}
	<img src={fallback} loading="lazy" alt="" class={['shrink-0 object-contain', className]} />
{/if}
