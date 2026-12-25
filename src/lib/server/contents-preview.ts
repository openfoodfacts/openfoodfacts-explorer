import { render } from 'svelte/server';
import ContentPage from '#lib/content/ContentPage.svelte';
import { frontmatterTitle, splitFrontmatter } from '#lib/content/frontmatter.js';
import { parseMarkdown, safeImageUrl } from '#lib/content/markdown.js';
import {
	collectImageUrls,
	isInlineImage,
	repeatsTooMuch,
	resolveAssetUrls,
	type PreviewRequest
} from '#lib/api/contents.js';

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
 * Render a page sent by the CMS as a full HTML document, with the same component and styles as
 * the live page. Returns null if the document would be too large.
 */
export async function renderPreviewDocument(
	fetch: typeof globalThis.fetch,
	request: PreviewRequest,
	options: { css: string; base: string }
): Promise<string | null> {
	const { data, body } = splitFrontmatter(request.content);
	const title = frontmatterTitle(data);
	const tree = parseMarkdown(body);
	if (repeatsTooMuch(tree)) return null;

	const assets = request.assets_context
		? await resolveAssetUrls(fetch, collectImageUrls(tree), request.assets_context)
		: new Map<string, string>();

	const resolveImage = (url: string) =>
		assets.get(url) ?? (isInlineImage(url) ? url : safeImageUrl(url, options.base));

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

	return `<!doctype html>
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
}
