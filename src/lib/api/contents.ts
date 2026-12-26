import type { Nodes } from 'mdast';
import { collectDefinitions, safeUrl } from '#lib/content/markdown.js';

// Pages written in Markdown in openfoodfacts-contents and edited with Sveltia CMS.
// See https://github.com/openfoodfacts/openfoodfacts-contents/blob/main/docs/explain-rendering.md

const RAW_BASE_URL = 'https://raw.githubusercontent.com';

/** The CMS sends the whole page, with unsaved images inlined as `data:` URLs */
export const PREVIEW_MAX_BYTES = 2 * 1024 * 1024;
/**
 * Limits for the text of a page. Parsing has a time limit too, because the time depends more on
 * the text than on its size. The current site's FAQ has about 70,000 characters and 900 lines.
 */
export const PREVIEW_MAX_CHARACTERS = 100_000;
export const PREVIEW_MAX_LINES = 5_000;
const MAX_BRANCHES = 3;
const MAX_PATH_MAP_ENTRIES = 10;
const MAX_RESOLVED_IMAGES = 30;
/** For branch names and folders, which are repeated in the address of every image */
const MAX_NAME_LENGTH = 255;

const BRANCH_PATTERN = /^[A-Za-z0-9._/-]+$/;
/** A repository folder such as `static/uploads`: no `..` segment and no encoded characters */
const FOLDER_PATTERN = /^(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/;

/** Where the images of a page are */
export type AssetsContext = {
	/** The content repository, as `owner/name` */
	repo: string;
	/** The draft branch of the page, if it has one, then the published branch */
	branches: string[];
	/** Repository folder of each public folder, such as `{ '/uploads': 'static/uploads' }` */
	pathMap: Record<string, string>;
};

/** The JSON body the CMS sends */
export type PreviewRequest = {
	/** The whole Markdown file, with its frontmatter */
	content: string;
	/** Left out when the CMS isn't connected to a GitHub repository */
	assets_context?: AssetsContext;
};

export function isValidBranch(branch: string): boolean {
	return (
		branch.length <= MAX_NAME_LENGTH &&
		BRANCH_PATTERN.test(branch) &&
		!branch.includes('..') &&
		!branch.startsWith('/')
	);
}

/**
 * Compute the raw url where to retrieve a file in github
 * given branch name and path
 */
export function rawFileUrl(repo: string, branch: string, path: string): string {
	return `${RAW_BASE_URL}/${repo}/${branch}/${path.replace(/^\/+/, '')}`;
}

/**
 * The raw URL of a file, or null if the path leaves the repository and branch once the URL is
 * normalized (for example with `%2e%2e/`).
 */
export function confinedRawFileUrl(repo: string, branch: string, path: string): string | null {
	let url: URL;
	try {
		url = new URL(rawFileUrl(repo, branch, path));
	} catch {
		return null;
	}
	const prefix = `/${repo}/${branch}/`;
	return url.origin === RAW_BASE_URL && url.pathname.startsWith(prefix) && url.search === ''
		? url.href
		: null;
}

/**
 * Check the body of a preview request, which should be a `PreviewRequest`. Returns the request, or
 * a message saying what is wrong.
 * Images are only loaded from `contentsRepo`, so the preview can't be used to proxy any repo.
 */
export function parsePreviewRequest(value: unknown, contentsRepo: string): PreviewRequest | string {
	if (typeof value !== 'object' || value === null) return 'Expected a JSON object';
	const { content, assets_context: context } = value as Record<string, unknown>;
	if (typeof content !== 'string') return '`content` must be a string';

	if (context === undefined) return { content };
	if (typeof context !== 'object' || context === null) return '`assets_context` must be an object';

	const { repo, branches, pathMap } = context as Record<string, unknown>;
	if (typeof repo !== 'string') return '`assets_context.repo` must be a string';
	// Not an error: nothing is wrong with the request, so a CMS on a fork can still preview its text
	if (repo !== contentsRepo) return { content };
	if (!Array.isArray(branches) || !branches.every((b) => typeof b === 'string' && isValidBranch(b)))
		return '`assets_context.branches` must be a list of branch names';
	if (typeof pathMap !== 'object' || pathMap === null) return '`assets_context.pathMap` is missing';

	const safePathMap = Object.fromEntries(
		Object.entries(pathMap)
			.filter(
				([from, to]) =>
					from.startsWith('/') &&
					from.length <= MAX_NAME_LENGTH &&
					typeof to === 'string' &&
					to.length <= MAX_NAME_LENGTH &&
					!to.startsWith('/') &&
					FOLDER_PATTERN.test(to)
			)
			.slice(0, MAX_PATH_MAP_ENTRIES)
	) as Record<string, string>;

	return {
		content,
		assets_context: {
			repo,
			branches: [...new Set(branches as string[])].slice(0, MAX_BRANCHES),
			pathMap: safePathMap
		}
	};
}

/**
 * Every image URL in a Markdown tree: direct images, and the definitions `![alt][id]` points
 * to. Definitions used only by links are left out, so they don't count against the image limit.
 */
export function collectImageUrls(tree: Nodes): Set<string> {
	const definitions = collectDefinitions(tree);
	const urls = new Set<string>();
	const visit = (node: Nodes) => {
		if (node.type === 'image') urls.add(node.url);
		if (node.type === 'imageReference') {
			const definition = definitions.get(node.identifier);
			if (definition) urls.add(definition.url);
		}
		if ('children' in node) for (const child of node.children) visit(child as Nodes);
	};
	visit(tree);
	return urls;
}

/** The repository path for a public URL such as `/uploads/a.png`, using the CMS path map */
export function mapAssetPath(
	url: string,
	pathMap: Record<string, string> | [string, string][]
): string | null {
	const entries = Array.isArray(pathMap) ? pathMap : Object.entries(pathMap);
	// The longest folder first, so that `/uploads/2026` is tried before `/uploads`
	for (const [from, to] of entries.toSorted(([a], [b]) => b.length - a.length)) {
		// The CMS sends `/uploads` without a slash; match whole folders only
		const folder = from.replace(/\/?$/, '/');
		if (url.startsWith(folder)) {
			const rest = url.slice(folder.length);
			// security: avoid escape of repository
			if (/\.\.|%2e|\\|[?#]/i.test(rest)) return null;
			return `${to.replace(/\/?$/, '/')}${rest.replace(/^\/+/, '')}`;
		}
	}
	return null;
}

/**
 * Turn CMS media paths into GitHub raw URLs. Each image uses the first branch that has it
 * (the draft branch, then `main`), as described in the CMS docs.
 */
export async function resolveAssetUrls(
	fetch: typeof globalThis.fetch,
	urls: Iterable<string>,
	context: AssetsContext
): Promise<Map<string, string>> {
	const resolved = new Map<string, string>();
	const lastBranch = context.branches.at(-1);
	if (!lastBranch) return resolved;

	const entries = Object.entries(context.pathMap).slice(0, MAX_PATH_MAP_ENTRIES);
	const paths: [string, string][] = [];
	for (const url of urls) {
		const path = mapAssetPath(url, entries);
		if (path !== null && confinedRawFileUrl(context.repo, lastBranch, path))
			paths.push([url, path]);
		if (paths.length >= MAX_RESOLVED_IMAGES) break;
	}

	await Promise.all(
		paths.map(async ([url, path]) => {
			for (const branch of context.branches.slice(0, -1)) {
				const candidate = confinedRawFileUrl(context.repo, branch, path);
				if (!candidate) continue;
				try {
					const response = await fetch(candidate, {
						method: 'HEAD',
						signal: AbortSignal.timeout(3000)
					});
					if (response.ok) {
						resolved.set(url, candidate);
						return;
					}
				} catch {
					// try the next branch
				}
			}
			const fallback = confinedRawFileUrl(context.repo, lastBranch, path);
			if (fallback) resolved.set(url, fallback);
		})
	);
	return resolved;
}

const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+$/;

/** Unsaved images reach the preview inlined. SVG is left out because it can carry scripts. */
export function isInlineImage(url: string): boolean {
	return DATA_IMAGE.test(url);
}

/**
 * Whether the text of a page is over the limits. The data of inlined images doesn't count: it is
 * quick to parse, wherever it is in the text.
 */
export function isTooLong(content: string): boolean {
	const text = content.replace(/(data:image\/[a-z0-9.+-]+;base64,)[A-Za-z0-9+/=]+/g, '$1');
	return text.length > PREVIEW_MAX_CHARACTERS || text.split(/\r\n?|\n/).length > PREVIEW_MAX_LINES;
}

/**
 * The same limit once the page is parsed. `isTooLong` leaves out everything that looks like an
 * inlined image, while this only leaves out the data of real ones, not of text, code or links.
 */
export function hasTooMuchText(text: string, tree: Nodes): boolean {
	const definitions = collectDefinitions(tree);
	const usedDefinitions = new Set<string>();
	let length = text.length;
	const leaveOutData = (url = '') => {
		length -= /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=]*)$/.exec(url)?.[1].length ?? 0;
	};
	const visit = (node: Nodes) => {
		if (node.type === 'image') leaveOutData(node.url);
		// The data is in the definition, so it is in the text once however often it is used
		if (node.type === 'imageReference' && !usedDefinitions.has(node.identifier)) {
			usedDefinitions.add(node.identifier);
			leaveOutData(definitions.get(node.identifier)?.url);
		}
		if ('children' in node) for (const child of node.children) visit(child as Nodes);
	};
	visit(tree);
	return length > PREVIEW_MAX_CHARACTERS;
}

/** The bytes a value takes in an HTML attribute, where `&` becomes `&amp;` */
function attributeSize(value: string | null | undefined): number {
	const escaped = (value ?? '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('"', '&quot;');
	return new TextEncoder().encode(escaped).length;
}

/**
 * Whether the addresses and titles on a page would make it too large. Each `[text][id]` and
 * `![alt][id]` repeats those of its definition, and each image from the CMS repeats the branch and
 * folder, so a small page could grow to hundreds of megabytes.
 */
export function repeatsTooMuch(
	tree: Nodes,
	resolveImage: (url: string) => string | null,
	base: string
): boolean {
	const definitions = collectDefinitions(tree);
	let size = 0;
	const visit = (node: Nodes) => {
		if (size > PREVIEW_MAX_BYTES) return;
		if (node.type === 'linkReference') {
			const url = definitions.get(node.identifier)?.url ?? '';
			// An address that isn't shown still has to be read for every link
			size += Math.max(url.length, attributeSize(safeUrl(url, base)));
		}
		if (node.type === 'image' || node.type === 'imageReference') {
			const image = node.type === 'image' ? node : definitions.get(node.identifier);
			const src = image ? resolveImage(image.url) : null;
			if (image && src !== null) {
				// The data of `![alt](data:…)` is on the page only once, as in the request
				const isSentOnce = node.type === 'image' && src === node.url;
				size += (isSentOnce ? 0 : attributeSize(src)) + attributeSize(image.title);
			}
		}
		if ('children' in node) for (const child of node.children) visit(child as Nodes);
	};
	visit(tree);
	return size > PREVIEW_MAX_BYTES;
}
