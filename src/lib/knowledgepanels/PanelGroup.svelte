<script lang="ts">
	import type { KnowledgePanelGroupElement, KnowledgePanels } from '#lib/api.js';
	import ImageButton from '#lib/ui/ImageButton.svelte';
	import Panel from './Panel.svelte';

	let {
		element,
		panels: panels,
		code: code
	}: {
		element: KnowledgePanelGroupElement;
		panels: KnowledgePanels;
		/** Optional product code to enable product-specific features like product links */
		code?: string;
	} = $props();

	let groupEl = $derived(element.panel_group_element);
	let previewImageUrl = $derived(
		groupEl.image?.sizes['400']?.url ??
			groupEl.image?.sizes['200']?.url ??
			groupEl.image?.sizes['100']?.url ??
			groupEl.image?.sizes['full']?.url
	);
</script>

<h3 class="my-3 text-lg font-bold sm:text-xl">{groupEl.title}</h3>
<div class="flex flex-col gap-4 md:flex-row">
	<div class="flex min-w-0 grow flex-col gap-2">
		{#each groupEl.panel_ids as id, index (`${index}:${id}`)}
			{const panel = $derived(panels[id])}
			{#if panel != null}
				<Panel {panel} {panels} {id} productCode={code} />
			{/if}
		{/each}
	</div>

	{#if groupEl.image != null && previewImageUrl != null}
		{const parsedImageId = $derived(Number(groupEl.image.id))}
		<div class="md:max-w-64 md:shrink-0">
			<ImageButton
				src={previewImageUrl}
				alt={groupEl.image.alt}
				rawImageId={Number.isFinite(parsedImageId) ? parsedImageId : undefined}
				productCode={code}
			/>
		</div>
	{/if}
</div>
