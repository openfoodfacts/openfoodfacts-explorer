<script lang="ts">
	import type { Root } from 'mdast';
	import { collectDefinitions, collectHeadingIds, parseMarkdown } from './markdown';
	import MarkdownNode from './MarkdownNode.svelte';

	type Props = {
		/** Markdown source, with optional `:::callout`, `:::cards`/`:::card` and `::button` blocks */
		source: string;
		/** The parsed source, if the caller already has it */
		tree?: Root;
		/** Site-relative links and images are resolved against this URL */
		base?: string;
		/** Added to Markdown heading depths so they fit under the page's own headings */
		headingOffset?: number;
		/** Decides the `src` of each image, or hides it with null. Defaults to HTTPS images only. */
		resolveImage?: (url: string) => string | null;
		/**
		 * Put in front of `#section` links. The CMS shows the preview in a `srcdoc` iframe, where a
		 * bare fragment resolves against the CMS page; `about:srcdoc` keeps it in the preview.
		 */
		fragmentBase?: string;
	};

	let {
		source,
		tree: parsed,
		base,
		headingOffset = 1,
		resolveImage,
		fragmentBase
	}: Props = $props();

	let tree = $derived(parsed ?? parseMarkdown(source));
	let definitions = $derived(collectDefinitions(tree));
	let headingIds = $derived(collectHeadingIds(tree, source));
</script>

<MarkdownNode
	node={tree}
	{base}
	{headingOffset}
	{source}
	{resolveImage}
	{fragmentBase}
	{definitions}
	{headingIds}
/>
