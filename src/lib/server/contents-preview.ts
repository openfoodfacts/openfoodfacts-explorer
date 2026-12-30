import { runInNewContext } from 'node:vm';
import { render } from 'svelte/server';
import ContentPage from '#lib/content/ContentPage.svelte';
import { frontmatterTitle, splitFrontmatter } from '#lib/content/frontmatter.js';
import { parseMarkdown, safeImageUrl } from '#lib/content/markdown.js';
import {
	collectImageUrls,
	hasTooMuchText,
	isInlineImage,
	PREVIEW_MAX_BYTES,
	repeatsTooMuch,
	resolveAssetUrls,
	type PreviewRequest
} from '#lib/api/contents.js';

/** In milliseconds. A page as long as the current site's FAQ takes about 200. */
const PARSE_TIME_LIMIT = 2000;

/** For the HTML of a page without its styles: the request, and as much again in repeated addresses */
const MAX_MARKUP_BYTES = 2 * PREVIEW_MAX_BYTES;

const LOCAL_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;

// The page has no scripts. If one ever got in, this stops it from running.
const CONTENT_POLICY = "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'";

/**
 * Whether a site may call the preview. The CMS runs on another site, so the browser needs CORS
 * headers. `allowed` is `CONTENTS_PREVIEW_ORIGINS`; in development http://localhost and
 * http://127.0.0.1 are allowed too, on any port.
 */
export function isAllowedPreviewOrigin(
	origin: string,
	allowed: ReadonlySet<string>,
	dev: boolean
): boolean {
	return allowed.has(origin) || (dev && LOCAL_ORIGIN.test(origin));
}

export function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

/**
 * Parse a page, but stop when the time is up. Some Markdown would take minutes, such as one line
 * with thousands of nested lists, and the server can't answer anyone else in the meantime.
 */
function parsePage(content: string) {
	const parse = () => {
		const { data, body } = splitFrontmatter(content);
		return { title: frontmatterTitle(data), body, tree: parseMarkdown(body) };
	};
	return runInNewContext('parse()', { parse }, { timeout: PARSE_TIME_LIMIT }) as ReturnType<
		typeof parse
	>;
}

/** Whether a page failed because parsing ran out of time, or because its nesting filled the stack */
export function isTooComplex(error: unknown): boolean {
	return (
		error instanceof RangeError ||
		(error as { code?: unknown } | null)?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT'
	);
}

/**
 * Render a page sent by the CMS as a full HTML document, with the same component and styles as
 * the live page. Returns null if the document would be too large.
 */
export async function renderPreviewDocument(
	fetch: typeof globalThis.fetch,
	request: PreviewRequest,
	options: { css: string; base: string }
): Promise<string | null> {
	const { title, body, tree } = parsePage(request.content);
	if (hasTooMuchText(`${title ?? ''}${body}`, tree)) return null;

	const assets = request.assets_context
		? await resolveAssetUrls(fetch, collectImageUrls(tree), request.assets_context)
		: new Map<string, string>();

	// Kept, because checking a large inlined image again for every reference to it would be slow
	const sources = new Map<string, string | null>();
	const resolveImage = (url: string) => {
		let src = sources.get(url);
		if (src === undefined) {
			src = assets.get(url) ?? (isInlineImage(url) ? url : safeImageUrl(url, options.base));
			sources.set(url, src);
		}
		return src;
	};
	if (repeatsTooMuch(tree, resolveImage, options.base)) return null;

	const rendered = render(ContentPage, {
		props: {
			title,
			body,
			tree,
			base: options.base,
			resolveImage,
			// The CMS shows the preview in a srcdoc iframe
			fragmentBase: 'about:srcdoc'
		}
	});
	// The preview is never hydrated, so drop Svelte's hydration markers.
	// Text from the content is escaped, so every comment here comes from Svelte.
	const markup = rendered.body.replace(/<!--[\s\S]*?-->/g, '');

	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CONTENT_POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title ?? 'Preview')}</title>
<style>${options.css}</style>
${rendered.head}
</head>
<body class="bg-base-100 text-base-content">
${markup}
</body>
</html>`;
	const size = Buffer.byteLength(html) - Buffer.byteLength(options.css);
	return size > MAX_MARKUP_BYTES ? null : html;
}
