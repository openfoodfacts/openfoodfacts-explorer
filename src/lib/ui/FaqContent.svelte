<script lang="ts">
	import { tick } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { _ } from '#lib/i18n/index.js';
	import HtmlPurify from './HtmlPurify.svelte';

	type Props = { html: string };
	let { html }: Props = $props();

	let query = $state('');
	let matches = $state<number>();
	let noResults = $derived(query.trim() !== '' && matches === 0);
	let list: HTMLElement;

	// Show only the questions whose topic, title or answer contains the query
	$effect(() => {
		void html;
		const text = query.trim().toLowerCase();
		const cards = [...list.querySelectorAll<HTMLElement>('.faq-card')];
		for (const card of cards) {
			const parts = [
				card.closest('section')?.querySelector('h2'),
				...card.querySelectorAll('summary, .faq-answer-inner')
			];
			card.hidden =
				text !== '' && !parts.some((part) => part?.textContent?.toLowerCase().includes(text));
		}
		matches = cards.filter((card) => !card.hidden).length;
	});

	async function openLinkedQuestion() {
		const card = document.getElementById(location.hash.slice(1));
		const details = card?.querySelector('details');
		if (details) details.open = true;
		if (card?.hidden) {
			query = '';
			await tick();
			card.scrollIntoView();
		}
	}
	afterNavigate(openLinkedQuestion);
</script>

<svelte:window onhashchange={openLinkedQuestion} />

<div class="flex flex-col" bind:this={list}>
	<input
		type="search"
		class="input-bordered input mb-3 w-full"
		placeholder={`🔍 ${$_('faq.search_placeholder', { default: 'Search questions or keywords (e.g. Nutri-Score, account, scan...)' })}`}
		aria-label={$_('faq.search_placeholder', {
			default: 'Search questions or keywords (e.g. Nutri-Score, account, scan...)'
		})}
		bind:value={query}
	/>
	<p role="status" class:sr-only={!noResults}>
		{#if noResults}
			{$_('faq.no_results', { default: 'No questions match your search' })}
		{/if}
	</p>
	<HtmlPurify dirty={html} />
</div>

<style>
	/* The page title comes before the search box */
	div > :global(header) {
		order: -1;
	}
	/* A topic with no matching question */
	div :global(section:not(:has(.faq-card:not([hidden])))) {
		display: none;
	}
</style>
