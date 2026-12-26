<script lang="ts">
	import type { List, ListItem, Nodes, Paragraph } from 'mdast';
	import { calloutType, safeImageUrl, safeUrl, toPlainText, type Definitions } from './markdown';
	import MarkdownNode from './MarkdownNode.svelte';

	type Props = {
		node: Nodes;
		/** Site-relative links and images are resolved against this URL */
		base?: string;
		/** Added to Markdown heading depths so they fit under the page's own headings */
		headingOffset?: number;
		/** The Markdown the tree was parsed from, to show text that only looked like a directive */
		source?: string;
		/** Decides the `src` of each image, or hides it with null. Defaults to HTTPS images only. */
		resolveImage?: (url: string) => string | null;
		/** Link and image definitions, so `[text][id]` references can be resolved */
		definitions?: Definitions;
		/** Anchor ids for headings, so `[text](#section)` links can jump to them */
		headingIds?: Map<Nodes, string>;
		/** Put in front of `#section` links, for the CMS preview iframe */
		fragmentBase?: string;
	};

	let {
		node,
		base,
		headingOffset = 1,
		source,
		resolveImage,
		definitions,
		headingIds,
		fragmentBase
	}: Props = $props();

	const CALLOUT_CLASSES = {
		info: 'alert-info',
		success: 'alert-success',
		warning: 'alert-warning',
		error: 'alert-error'
	} as const;

	const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;

	function headingTag(depth: number) {
		return HEADING_TAGS[Math.min(5, depth + headingOffset - 1)];
	}

	function isDirectiveLabel(child: Nodes): child is Paragraph {
		return (
			child.type === 'paragraph' &&
			(child.data as { directiveLabel?: boolean } | undefined)?.directiveLabel === true
		);
	}

	/** remark-directive puts a `:::name[label]` label in a first paragraph */
	let label = $derived.by(() => {
		if (node.type !== 'containerDirective') return null;
		const first = node.children[0] as Nodes | undefined;
		return first && isDirectiveLabel(first) ? first : null;
	});

	let body = $derived.by((): Nodes[] => {
		if (!('children' in node)) return [];
		const children = node.children as Nodes[];
		return label ? children.slice(1) : children;
	});

	/** One blank line inside a list spaces out all of its items, as in CommonMark */
	function isLoose(list: List): boolean {
		return list.spread || list.children.some((item) => item.spread);
	}

	/** Paragraphs are only for loose lists. Text next to a checkbox stays on its line. */
	function itemContent(item: ListItem, loose: boolean): Nodes[] {
		const isTask = typeof item.checked === 'boolean';
		return item.children.flatMap((child, index): Nodes[] =>
			child.type === 'paragraph' && (!loose || (isTask && index === 0)) ? child.children : [child]
		);
	}

	function imageSrc(url: string | undefined): string | null {
		if (url === undefined) return null;
		return resolveImage ? resolveImage(url) : safeImageUrl(url, base);
	}

	function isExternal(href: string) {
		return /^https?:\/\//.test(href);
	}

	function linkHref(url: string | null | undefined): string | null {
		const href = safeUrl(url, base);
		return href?.startsWith('#') && fragmentBase ? `${fragmentBase}${href}` : href;
	}
</script>

{#snippet children(nodes: Nodes[])}
	{#each nodes as child, index (index)}
		<MarkdownNode
			node={child}
			{base}
			{headingOffset}
			{source}
			{resolveImage}
			{definitions}
			{headingIds}
			{fragmentBase}
		/>
	{/each}
{/snippet}

{#snippet items(list: List)}
	{const loose = $derived(isLoose(list))}
	{#each list.children as item, index (index)}
		<li>
			{#if typeof item.checked === 'boolean'}
				<input type="checkbox" class="checkbox checkbox-sm" checked={item.checked} disabled />
			{/if}
			{@render children(itemContent(item, loose))}
		</li>
	{/each}
{/snippet}

{#if node.type === 'root'}
	{@render children(body)}
{:else if node.type === 'paragraph'}
	<p>{@render children(body)}</p>
{:else if node.type === 'heading'}
	<svelte:element this={headingTag(node.depth)} id={headingIds?.get(node)}>
		{@render children(body)}
	</svelte:element>
{:else if node.type === 'text'}
	{node.value}
{:else if node.type === 'emphasis'}
	<em>{@render children(body)}</em>
{:else if node.type === 'strong'}
	<strong>{@render children(body)}</strong>
{:else if node.type === 'delete'}
	<del>{@render children(body)}</del>
{:else if node.type === 'inlineCode'}
	<code>{node.value}</code>
{:else if node.type === 'code'}
	<pre><code>{node.value}</code></pre>
{:else if node.type === 'break'}
	<br />
{:else if node.type === 'thematicBreak'}
	<hr />
{:else if node.type === 'blockquote'}
	<blockquote>{@render children(body)}</blockquote>
{:else if node.type === 'list'}
	{#if node.ordered}
		<ol class="list-decimal ps-6" start={node.start ?? undefined}>{@render items(node)}</ol>
	{:else}
		<ul class="list-disc ps-6">{@render items(node)}</ul>
	{/if}
{:else if node.type === 'link' || node.type === 'linkReference'}
	{const target = $derived(
		node.type === 'link' ? node.url : definitions?.get(node.identifier)?.url
	)}
	{const href = $derived(linkHref(target))}
	{#if href}
		<a
			class="link"
			{href}
			target={isExternal(href) ? '_blank' : undefined}
			rel={isExternal(href) ? 'noopener noreferrer' : undefined}
		>
			{@render children(body)}
		</a>
	{:else}
		<span>{@render children(body)}</span>
	{/if}
{:else if node.type === 'image' || node.type === 'imageReference'}
	{const definition = $derived(
		node.type === 'imageReference' ? definitions?.get(node.identifier) : node
	)}
	{const src = $derived(imageSrc(definition?.url))}
	{#if src}
		<img {src} alt={node.alt ?? ''} title={definition?.title ?? undefined} loading="lazy" />
	{:else if node.alt}
		<span>{node.alt}</span>
	{/if}
{:else if node.type === 'table'}
	<div class="overflow-x-auto">
		<table>
			{#if node.children[0]}
				<thead>
					<tr>
						{#each node.children[0].children as cell, column (column)}
							<th style:text-align={node.align?.[column] ?? undefined}>
								{@render children(cell.children as Nodes[])}
							</th>
						{/each}
					</tr>
				</thead>
			{/if}
			<tbody>
				{#each node.children.slice(1) as row, rowIndex (rowIndex)}
					<tr>
						{#each row.children as cell, column (column)}
							<td style:text-align={node.align?.[column] ?? undefined}>
								{@render children(cell.children as Nodes[])}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{:else if node.type === 'containerDirective' && node.name === 'callout'}
	<div
		role="note"
		class="not-prose my-4 alert block alert-soft text-base-content {CALLOUT_CLASSES[
			calloutType(node.attributes?.type)
		]}"
	>
		{#if label}
			<p class="mb-1 font-semibold">{@render children(label.children as Nodes[])}</p>
		{/if}
		<div class="space-y-2">{@render children(body)}</div>
	</div>
{:else if node.type === 'containerDirective' && node.name === 'cards'}
	{#if label}
		<p class="not-prose mt-6 mb-3 font-semibold">{@render children(label.children as Nodes[])}</p>
	{/if}
	<div class="not-prose {label ? 'mb-6' : 'my-6'} grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		{@render children(body)}
	</div>
{:else if node.type === 'containerDirective' && node.name === 'card'}
	<div class="card border border-base-300 bg-base-100 shadow-sm">
		<div class="card-body gap-2">
			{#if label}
				<h3 class="card-title text-base">{@render children(label.children as Nodes[])}</h3>
			{/if}
			{@render children(body)}
		</div>
	</div>
{:else if node.type === 'leafDirective' && node.name === 'button'}
	{const href = $derived(linkHref(node.attributes?.href))}
	{#if href}
		<p class="not-prose my-4">
			<a
				class="btn btn-primary"
				{href}
				target={isExternal(href) ? '_blank' : undefined}
				rel={isExternal(href) ? 'noopener noreferrer' : undefined}
			>
				{toPlainText(node, source)}
			</a>
		</p>
	{/if}
{:else if node.type === 'textDirective'}
	{toPlainText(node, source)}
{:else if node.type === 'containerDirective' || node.type === 'leafDirective'}
	<!-- Unknown component: keep its label and content, drop the wrapper -->
	{#if label}
		<p>{@render children(label.children as Nodes[])}</p>
	{/if}
	{@render children(body)}
{:else if node.type === 'tableCell'}
	{@render children(body)}
{/if}
<!-- Not rendered on purpose: html (raw HTML), definitions and footnotes -->
