import { dev } from '$app/env';
import { CONTENTS_PREVIEW_ORIGINS, CONTENTS_REPO } from '$app/env/private';
import { isTooLong, parsePreviewRequest, PREVIEW_MAX_BYTES } from '#lib/api/contents.js';
import {
	isAllowedPreviewOrigin,
	isTooComplex,
	renderPreviewDocument
} from '#lib/server/contents-preview.js';
import appCss from '../../../app.css?inline';
import type { RequestHandler } from './$types';

/**
 * Preview for openfoodfacts-contents: Sveltia CMS posts the page being edited and shows the
 * returned HTML in a sandboxed iframe.
 * Contract: https://github.com/openfoodfacts/openfoodfacts-contents/blob/main/docs/explain-rendering.md
 */

function corsHeaders(origin: string | null): Record<string, string> {
	if (!origin || !isAllowedPreviewOrigin(origin, CONTENTS_PREVIEW_ORIGINS, dev)) return {};
	return {
		'access-control-allow-origin': origin,
		'access-control-allow-methods': 'POST, OPTIONS',
		'access-control-allow-headers': 'content-type',
		'access-control-max-age': '600',
		vary: 'origin'
	};
}

export const OPTIONS: RequestHandler = ({ request }) => {
	const headers = corsHeaders(request.headers.get('origin'));
	return new Response(null, { status: Object.keys(headers).length ? 204 : 403, headers });
};

export const POST: RequestHandler = async ({ request, fetch, url }) => {
	const headers = corsHeaders(request.headers.get('origin'));
	// Errors carry the CORS headers too, so an allowed CMS can read why its request failed
	const fail = (status: number, message: string) =>
		new Response(message, {
			status,
			headers: {
				...headers,
				'content-type': 'text/plain; charset=utf-8',
				'cache-control': 'no-store'
			}
		});

	if (!Object.keys(headers).length) return fail(403, 'This site may not use the preview');

	const length = Number(request.headers.get('content-length') ?? 0);
	if (length > PREVIEW_MAX_BYTES) return fail(413, 'The page is too large to preview');

	let text: string;
	try {
		text = await request.text();
	} catch {
		return fail(413, 'The page is too large to preview');
	}
	if (new TextEncoder().encode(text).length > PREVIEW_MAX_BYTES) {
		return fail(413, 'The page is too large to preview');
	}

	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		return fail(400, 'The request body is not JSON');
	}

	const preview = parsePreviewRequest(json, CONTENTS_REPO);
	if (typeof preview === 'string') return fail(400, preview);
	if (isTooLong(preview.content)) return fail(413, 'The page is too large to preview');

	let html: string | null;
	try {
		html = await renderPreviewDocument(fetch, preview, { css: appCss, base: `${url.origin}/` });
	} catch (error) {
		if (isTooComplex(error)) return fail(413, 'The page is too complex to preview');
		console.error('Content preview failed:', error);
		return fail(500, 'The page could not be rendered');
	}
	if (html === null) return fail(413, 'The page is too large to preview');

	return new Response(html, {
		headers: {
			...headers,
			'content-type': 'text/html; charset=utf-8',
			'cache-control': 'no-store'
		}
	});
};
