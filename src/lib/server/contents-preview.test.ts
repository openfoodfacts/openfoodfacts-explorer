import { describe, expect, it, vi } from 'vitest';
import {
	escapeHtml,
	isAllowedPreviewOrigin,
	isTooComplex,
	renderPreviewDocument
} from './contents-preview';

const CONTENTS_REPO = 'openfoodfacts/openfoodfacts-contents';
const noFetch = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
const options = { css: '.x{}', base: 'https://world.openfoodfacts.org/' };

describe('isAllowedPreviewOrigin', () => {
	const none = new Set<string>();

	it('allows configured origins', () => {
		const configured = new Set(['https://contents.openfoodfacts.org', 'https://cms.example']);
		expect(isAllowedPreviewOrigin('https://cms.example', configured, false)).toBe(true);
		expect(isAllowedPreviewOrigin('https://evil.example', configured, false)).toBe(false);
	});

	it('allows local addresses only in development', () => {
		expect(isAllowedPreviewOrigin('http://localhost:5174', none, true)).toBe(true);
		expect(isAllowedPreviewOrigin('http://localhost:5174', none, false)).toBe(false);
		expect(isAllowedPreviewOrigin('http://localhost.evil.example', none, true)).toBe(false);
	});
});

describe('renderPreviewDocument', () => {
	it('stops parsing a page that would take minutes', async () => {
		const started = performance.now();
		const error = await renderPreviewDocument(
			noFetch,
			{ content: '- '.repeat(49_000) + 'x' },
			options
		).catch((reason: unknown) => reason);
		expect(isTooComplex(error)).toBe(true);
		expect(performance.now() - started).toBeLessThan(4000);
	});

	it('refuses a page whose text only looks like an inlined image', async () => {
		const image = `data:image/png;base64,${'A'.repeat(200_000)}`;
		const html = (content: string) => renderPreviewDocument(noFetch, { content }, options);
		expect(await html(image)).toBeNull();
		expect(await html(`---\ntitle: ${image}\n---\n\nText`)).toBeNull();
		expect(await html(`![new](${image})`)).toContain(image);
	});

	it('does not take other failures for a page that is too complex', () => {
		expect(isTooComplex(new RangeError('Maximum call stack size exceeded'))).toBe(true);
		expect(isTooComplex(new Error('Something else'))).toBe(false);
		expect(isTooComplex(null)).toBe(false);
	});

	it('renders a full page with the title from frontmatter and the styles', async () => {
		const html = await renderPreviewDocument(
			noFetch,
			{ content: '---\ntitle: Discover\n---\n\nSome **text**.' },
			options
		);
		expect(html).toMatch(/^<!doctype html>/);
		expect(html).toContain('<title>Discover</title>');
		expect(html).toContain('<style>.x{}</style>');
		expect(html).toMatch(/<h1[^>]*>Discover<\/h1>/);
		expect(html).toContain('<strong>text</strong>');
	});

	it('never outputs raw HTML from the content', async () => {
		const html = await renderPreviewDocument(
			noFetch,
			{ content: '---\ntitle: "<script>alert(1)</script>"\n---\n<script>alert(2)</script>' },
			options
		);
		expect(html).not.toContain('<script>');
		expect(html).toContain('<title>&lt;script&gt;alert(1)&lt;/script&gt;</title>');
	});

	it('does not let the page run scripts', async () => {
		const html = await renderPreviewDocument(noFetch, { content: 'Text' }, options);
		expect(html).toMatch(/<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
		expect(html).not.toContain('script-src');
	});

	it('shows unsaved inline images and CMS images from GitHub', async () => {
		const inline = 'data:image/png;base64,iVBORw0KGgo=';
		const html = await renderPreviewDocument(
			noFetch,
			{
				content: `![new](${inline})\n\n![saved](/uploads/a.png)`,
				assets_context: {
					repo: CONTENTS_REPO,
					branches: ['main'],
					pathMap: { '/uploads/': 'static/uploads/' }
				}
			},
			options
		);
		expect(html).toContain(`src="${inline}"`);
		expect(html).toContain(
			`src="https://raw.githubusercontent.com/${CONTENTS_REPO}/main/static/uploads/a.png"`
		);
	});

	it('keeps in-page links inside the srcdoc iframe', async () => {
		const html = await renderPreviewDocument(
			noFetch,
			{ content: '[Go](#section)\n\n## Section' },
			options
		);
		expect(html).toContain('href="about:srcdoc#section"');
		expect(html).toContain('id="section"');
	});

	it('renders the content components', async () => {
		const html = await renderPreviewDocument(
			noFetch,
			{ content: ':::callout{type=warning}\nCareful\n:::' },
			options
		);
		expect(html).toContain('alert-warning');
	});

	it('returns null when references would make the page too large', async () => {
		const content = `${'![photo][x] '.repeat(100)}\n\n[x]: https://example.org/${'a'.repeat(50_000)}`;
		expect(await renderPreviewDocument(noFetch, { content }, options)).toBeNull();
	});
});

describe('escapeHtml', () => {
	it('escapes the characters that matter in text and attributes', () => {
		expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
	});
});
