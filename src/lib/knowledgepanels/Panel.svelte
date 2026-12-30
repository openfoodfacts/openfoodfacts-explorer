<script lang="ts">
	import { dev } from '$app/env';

	import type {
		KnowledgeElement,
		KnowledgePanel,
		KnowledgePanels,
		KnowledgePanelTitle
	} from '#lib/api.js';

	import Card from '#lib/ui/Card.svelte';
	import { trackOffEvent } from '#lib/analytics.js';
	import Element from './Element.svelte';

	type Props = {
		panels: KnowledgePanels;
		panel: KnowledgePanel;
		inline?: boolean;
		id: string;
		link?: string;
		productCode?: string;
	};
	let { panels, panel, inline = false, id, link, productCode }: Props = $props();

	let expanded = $derived(panel?.expanded ?? false);

	const MONOCHROME_ICON_PATH = '/images/icons/dist/';

	function badgeUrls(title: KnowledgePanelTitle & { icon_urls?: string[] }): string[] {
		return title.icon_urls ?? (title.icon_url != null ? [title.icon_url] : []);
	}
</script>

{#snippet elementList(elements: KnowledgeElement[])}
	{#each elements as element, i (i)}
		<Element {element} {panels} {productCode} />
	{/each}
{/snippet}

{#snippet detailsElement(title: KnowledgePanelTitle, elements: KnowledgeElement[] = [])}
	<div
		class={[
			'collapse border border-base-300',
			elements.length !== 0 ? 'collapse-arrow' : 'collapse-close',
			panel.size && `kp-panel-size-${panel.size}`,
			panel.evaluation && `kp-panel-eval-${panel.evaluation}`,
			panel.level && `kp-panel-level-${panel.level}`,
			'type' in title && `kp-panel-type-${title.type}`
		]}
	>
		<input
			type="checkbox"
			checked={expanded}
			onchange={(e) => {
				if (!elements || elements.length === 0) return;
				trackOffEvent(
					'knowledge_panel',
					'panel_toggled',
					id?.trim().toLowerCase(),
					e.currentTarget.checked ? 1 : 0
				);
			}}
		/>

		<div
			class={[
				'collapse-title my-2 flex w-full cursor-pointer items-center p-2 select-none hover:bg-base-200 dark:hover:bg-base-100'
			]}
		>
			{#if title.icon_url != null}
				<img
					class={[
						'kp-icon mr-4 ml-2 h-12 w-12 object-contain',
						title.icon_size && `kp-icon-${title.icon_size}`,
						{
							'kp-icon-from-eval': title.icon_color_from_evaluation,
							'kp-icon-monochrome': title.icon_url.includes(MONOCHROME_ICON_PATH)
						}
					]}
					src={title.icon_url}
					alt={title.title}
					loading="lazy"
				/>
			{/if}
			<!-- The title padding above replaces the one daisyUI keeps free for the arrow -->
			<div class={['grow', elements.length !== 0 && 'pe-10']}>
				<div class="kp-title">{title.title}</div>
				{#if title.subtitle != null}
					<h3 class="kp-subtitle text-sm text-secondary italic">{title.subtitle}</h3>
				{/if}
			</div>
		</div>
		<div class="collapse-content">
			{#if elements}
				{@render elementList(elements)}
			{/if}
		</div>
	</div>
{/snippet}

<div {id}>
	{#if panel == null}
		{#if dev}
			<div class="alert alert-warning">Panel is null</div>
		{/if}
	{:else if panel.type === 'inline' || inline}
		{#if panel.elements != null}
			<div>{@render elementList(panel.elements)}</div>
		{/if}
	{:else if panel.type === 'card' && panel.title_element != null && panel.elements != null && panel.expanded === false}
		{const badges = $derived(badgeUrls(panel.title_element))}
		<div class="collapse-arrow collapse rounded-2xl bg-white shadow-md dark:bg-base-200">
			<input type="checkbox" aria-labelledby="{id}-title" data-card-toggle />
			<div class="collapse-title flex min-h-0 items-start gap-4 py-3 ps-6">
				{#if badges.length > 0}
					<div
						class="mt-1 flex min-w-20 shrink-0 flex-col items-center gap-2 sm:min-w-24 sm:flex-row sm:items-start"
					>
						{#each badges as url (url)}
							<img class="h-10 w-auto" src={url} alt="" />
						{/each}
					</div>
				{/if}
				<div>
					<h2 id="{id}-title" class="text-lg font-bold">
						{panel.title_element.title}
					</h2>
					{#if panel.title_element.subtitle != null}
						<ul class="text-sm text-secondary">
							{#each panel.title_element.subtitle.split('\n') as line, i (i)}
								<li
									class="ps-4 -indent-4 before:me-2 before:font-bold before:content-['•'] only:ps-0 only:indent-0 only:before:hidden sm:inline sm:ps-0 sm:not-first:before:ms-2 sm:first:before:hidden"
								>
									{line}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</div>
			<div class="collapse-content px-6">{@render elementList(panel.elements)}</div>
		</div>
	{:else if panel.type === 'card' && panel.title_element != null && panel.elements != null}
		<Card>
			<div class="flex items-center">
				<h2 class="my-3 grow text-2xl font-bold sm:text-4xl">{panel.title_element.title}</h2>
				{#if link != null}
					<a class="link" href={link}>Go back</a>
				{/if}
			</div>

			{@render elementList(panel.elements)}
		</Card>
	{:else if panel.title_element != null}
		{@render detailsElement(panel.title_element, panel.elements)}
	{:else if dev}
		<div class="alert alert-warning">Panel is missing title or elements</div>
		<pre class="break-all whitespace-pre-wrap">{JSON.stringify(panel, null, 2)}</pre>
	{/if}
</div>

<style lang="postcss">
	@reference 'tailwindcss';

	@media (prefers-color-scheme: dark) {
		/* Flip black knowledge panel icons to white so they stay readable on a dark
		   background. Only monochrome icons are inverted: see MONOCHROME_ICON_PATH. */
		.kp-icon-monochrome,
		.kp-icon-from-eval {
			@apply invert;
		}
	}

	/*.kp-icon-small {
		@apply h-6 w-6;
	}*/

	.kp-panel-size-small .kp-title {
		@apply text-sm;
	}
	.kp-panel-size-small .kp-subtitle {
		@apply text-xs;
	}

	.kp-panel-eval-good {
		@apply border-green-500;
	}
	.kp-panel-eval-good .kp-icon-from-eval.kp-icon {
		@apply text-green-500;
	}

	.kp-panel-eval-average {
		@apply border-yellow-500;
	}
	.kp-panel-eval-average .kp-icon-from-eval.kp-icon {
		@apply text-yellow-500;
	}

	.kp-panel-eval-unknown {
		@apply border-gray-500;
	}
	.kp-panel-eval-unknown .kp-icon-from-eval.kp-icon {
		@apply text-gray-500;
	}

	.kp-panel-eval-bad {
		@apply border-red-500;
	}
	.kp-panel-eval-bad .kp-icon-from-eval.kp-icon {
		@apply text-red-500;
	}

	.kp-panel-type-percentage .kp-title {
		@apply border-none;
	}
</style>
