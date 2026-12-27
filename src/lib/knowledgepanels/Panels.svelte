<!--
@component
This component displays knowledge panels.
It can show a summary of the panels at the top, with links to each panel section.

Props:
- `panels: Record<string, KnowledgePanel>` - The knowledge panels to display.
- `code?: string` - The product code associated with the panels (optional).
- `summary?: boolean` - Whether to show a summary of the panels at the top (default: true).
- `roots?: string[]` - An array of root panel types to filter which panels to display.
  If not provided, all panels are displayed.
-->
<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import type { KnowledgePanelElement, KnowledgePanels } from '#lib/api.js';
	import Panel from './Panel.svelte';
	import { validatePanelTree } from './validatePanelTree';
	import IconMdiUnfoldMoreHorizontal from '@iconify-svelte/mdi/unfold-more-horizontal';
	import IconMdiUnfoldLessHorizontal from '@iconify-svelte/mdi/unfold-less-horizontal';

	type Props = {
		panels: KnowledgePanels;
		code?: string;
		summary?: boolean;
		roots?: string[];
	};

	let { panels, code, summary = true, roots }: Props = $props();
	const warnedResponses: object[] = [];

	const SUMMARY_ID = 'knowledge-panels';

	let rootPanels = $derived(
		roots == null
			? panels
			: Object.fromEntries(
					Object.entries(panels).filter(
						([id, panel]) =>
							roots.includes(id) || (panel?.type != null && roots.includes(panel.type))
					)
				)
	);
	let validation = $derived(validatePanelTree(panels, Object.keys(rootPanels)));

	$effect(() => {
		if (validation.valid || warnedResponses.indexOf(panels) !== -1) return;
		warnedResponses.push(panels);
		console.warn('[knowledge-panels] Rejected panel response during preflight validation.', {
			reason: validation.reason,
			panelId: validation.panelId
		});
	});

	let sections = $derived.by(() => {
		const toDisplay = Object.entries(rootPanels)
			.map(([_, panel]) => panel?.elements ?? [])
			.flat()
			.filter(
				(it): it is KnowledgePanelElement =>
					it.element_type === 'panel' && it.panel_element?.panel_id in panels
			)
			.map((it) => it.panel_element?.panel_id);

		return Object.entries(panels).filter(
			([id, panel]) => id && toDisplay.includes(id) && panel?.title_element
		);
	});

	let hasCollapsedCards = $derived(
		sections.some(([, panel]) => panel?.type === 'card' && panel.expanded === false)
	);
	let cardsContainer = $state<HTMLElement>();
	let allCardsOpen = $state(false);

	function cardToggles(): HTMLInputElement[] {
		return [...(cardsContainer?.querySelectorAll<HTMLInputElement>('[data-card-toggle]') ?? [])];
	}

	function updateAllCardsOpen() {
		allCardsOpen = cardToggles().every((toggle) => toggle.checked);
	}

	$effect(() => {
		void rootPanels;
		updateAllCardsOpen();
	});

	function toggleAllCards() {
		const open = !allCardsOpen;
		for (const toggle of cardToggles()) toggle.checked = open;
		allCardsOpen = open;
	}
</script>

{#if !validation.valid}
	<div class="alert alert-warning">
		{$_('product.knowledge_panels.invalid_response', {
			default:
				'These panels could not be displayed because their references are invalid or too complex.'
		})}
	</div>
{:else}
	{#if summary}
		<div>
			<div class="absolute ms-5 max-w-max rounded-xl bg-secondary px-4 text-secondary-content">
				Summary
			</div>

			<div class="mt-3 border-b-2 border-dashed border-secondary"></div>

			<div class="my-4 flex flex-row flex-wrap justify-center gap-2 md:gap-4" id={SUMMARY_ID}>
				{#each sections as [panelKey, panel] (panelKey)}
					<a class="btn text-lg btn-secondary" href={'#' + panelKey}>
						{panel.title_element!.title}
					</a>
				{/each}
			</div>

			<div class="border-b-2 border-dashed border-secondary"></div>
		</div>
	{/if}

	{#if hasCollapsedCards}
		<div class="flex justify-end">
			<button class="btn btn-ghost btn-sm" onclick={toggleAllCards}>
				{#if allCardsOpen}
					<IconMdiUnfoldLessHorizontal class="h-4 w-4" />
					{$_('product.knowledge_panels.collapse_all', { default: 'Collapse all' })}
				{:else}
					<IconMdiUnfoldMoreHorizontal class="h-4 w-4" />
					{$_('product.knowledge_panels.expand_all', { default: 'Expand all' })}
				{/if}
			</button>
		</div>
	{/if}

	<div bind:this={cardsContainer} onchange={updateAllCardsOpen}>
		{#each Object.entries(rootPanels) as [id, panel] (id)}
			{#if panel != null}
				<Panel {panel} {panels} {id} link={'#' + SUMMARY_ID} productCode={code} inline />
			{/if}
		{/each}
	</div>
{/if}
