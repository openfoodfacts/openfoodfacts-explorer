<script lang="ts">
	import type { Root } from 'mdast';
	import type { Snippet } from 'svelte';
	import MarkdownContent from './MarkdownContent.svelte';

	type Props = {
		/** From the page's frontmatter */
		title: string | null;
		/** Markdown body, without the frontmatter */
		body: string;
		/** The parsed body, if the caller already has it */
		tree?: Root;
		/** Site-relative links and images are resolved against this URL */
		base?: string;
		resolveImage?: (url: string) => string | null;
		/**
		 * Put in front of `#section` links. The CMS shows the preview in a `srcdoc` iframe, where a
		 * bare fragment resolves against the CMS page; `about:srcdoc` keeps it in the preview.
		 */
		fragmentBase?: string;
		/** Shown above the title, for notices such as a language fallback */
		notice?: Snippet;
	};

	let { title, body, tree, base, resolveImage, fragmentBase, notice }: Props = $props();
</script>

<!-- Meant for both the CMS preview and the live content pages, so editors see what readers see -->
<article
	class="mx-auto prose max-w-4xl px-4 py-4 sm:py-8 dark:prose-invert prose-table:block prose-table:overflow-x-auto"
>
	{@render notice?.()}
	{#if title}
		<h1>{title}</h1>
	{/if}
	<MarkdownContent
		source={body}
		{tree}
		{base}
		{resolveImage}
		{fragmentBase}
		headingOffset={title ? 1 : 0}
	/>
</article>
