import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import type { Nodes, Root } from 'mdast';

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkDirective);

/**
 * Parse Markdown into a syntax tree. The tree is rendered by `MarkdownContent.svelte`
 * node by node, so raw HTML in the source is never injected into the page.
 *
 * `:::name` blocks (remark-directive) are how content authors use Explorer components.
 */
export function parseMarkdown(source: string): Root {
	return processor.runSync(processor.parse(source)) as Root;
}

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * Return a URL that is safe to put in an `href` or `src`, or null.
 * Site-relative URLs are resolved against `base` (the site the content was written for).
 */
export function safeUrl(url: string | null | undefined, base?: string): string | null {
	if (!url) return null;
	const trimmed = url.trim();
	if (trimmed.startsWith('#')) return trimmed;

	try {
		const resolved = base ? new URL(trimmed, base) : new URL(trimmed);
		return SAFE_PROTOCOLS.has(resolved.protocol) ? resolved.href : null;
	} catch {
		return null;
	}
}

/** Only images over HTTPS are shown */
export function safeImageUrl(url: string | null | undefined, base?: string): string | null {
	const safe = safeUrl(url, base);
	return safe?.startsWith('https://') ? safe : null;
}

const BLOCK_PARENTS = new Set([
	'root',
	'blockquote',
	'list',
	'listItem',
	'table',
	'tableRow',
	'containerDirective'
]);

/**
 * The text of a node and its children, for search and labels. Inline pieces such as
 * `Down**load**` are joined as written; blocks are separated by a space.
 *
 * Prose like "e-mail:contact@…" or "Contact:team" parses as a text directive, and no inline
 * component exists, so it keeps its original characters (from `source` when given).
 */
export function toPlainText(node: Nodes, source?: string): string {
	if (node.type === 'textDirective') {
		const start = node.position?.start.offset;
		const end = node.position?.end.offset;
		if (source !== undefined && start !== undefined && end !== undefined) {
			return source.slice(start, end);
		}
		return `:${node.name}${node.children.map((child) => toPlainText(child, source)).join('')}`;
	}
	if ('value' in node && typeof node.value === 'string' && node.type !== 'html') {
		return node.value;
	}
	if ('children' in node) {
		const separator = BLOCK_PARENTS.has(node.type) ? ' ' : '';
		return node.children.map((child) => toPlainText(child as Nodes, source)).join(separator);
	}
	return '';
}

/** A GitHub-style anchor for a heading: `## Who we are?` becomes `who-we-are` */
export function slugify(text: string): string {
	return text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s_-]/gu, '')
		.replace(/\s/g, '-');
}

/** An `id` for each heading, from its text, with `-1`, `-2`… added to repeated names */
export function collectHeadingIds(tree: Nodes, source?: string): Map<Nodes, string> {
	const ids = new Map<Nodes, string>();
	const used = new Set<string>();
	// The next suffix to try for each slug, so repeated headings don't recount from 1
	const nextSuffix = new Map<string, number>();
	const visit = (node: Nodes) => {
		if (node.type === 'heading') {
			const slug = slugify(toPlainText(node, source));
			if (slug) {
				let id = slug;
				let n = nextSuffix.get(slug) ?? 1;
				while (used.has(id)) id = `${slug}-${n++}`;
				nextSuffix.set(slug, n);
				used.add(id);
				ids.set(node, id);
			}
		}
		if ('children' in node) for (const child of node.children) visit(child as Nodes);
	};
	visit(tree);
	return ids;
}

export type Definitions = Map<string, { url: string; title?: string | null }>;

/** Link and image definitions (`[id]: https://…`), for `[text][id]` and `![alt][id]` */
export function collectDefinitions(node: Nodes, definitions: Definitions = new Map()): Definitions {
	if (node.type === 'definition' && !definitions.has(node.identifier)) {
		definitions.set(node.identifier, { url: node.url, title: node.title });
	}
	if ('children' in node) {
		for (const child of node.children) collectDefinitions(child as Nodes, definitions);
	}
	return definitions;
}

export const CALLOUT_TYPES = ['info', 'success', 'warning', 'error'] as const;
export type CalloutType = (typeof CALLOUT_TYPES)[number];

export function calloutType(value: string | null | undefined): CalloutType {
	return CALLOUT_TYPES.find((type) => type === value) ?? 'info';
}
