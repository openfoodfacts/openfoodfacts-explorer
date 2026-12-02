<script lang="ts">
	import { collectDefinitions, collectHeadingIds, parseMarkdown } from './markdown';
	import MarkdownNode from './MarkdownNode.svelte';

	type Props = {
		/** Markdown source, with optional `:::callout`, `:::cards`/`:::card` and `::button` blocks */
		source: string;
		/** Site-relative links and images are resolved against this URL */
		base?: string;
		/** Added to Markdown heading depths so they fit under the page's own headings */
		headingOffset?: number;
		/** Decides the `src` of each image, or hides it with null. Defaults to HTTPS images only. */
		resolveImage?: (url: string) => string | null;
	};

	let { source, base, headingOffset = 1, resolveImage }: Props = $props();

	let tree = $derived(parseMarkdown(source));
	let definitions = $derived(collectDefinitions(tree));
	let headingIds = $derived(collectHeadingIds(tree, source));
</script>

<MarkdownNode
	node={tree}
	{base}
	{headingOffset}
	{source}
	{resolveImage}
	{definitions}
	{headingIds}
/>
