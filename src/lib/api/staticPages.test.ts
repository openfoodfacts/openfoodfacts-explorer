import { describe, expect, it, vi } from 'vitest';
import { sanitize } from 'isomorphic-dompurify';
import {
	extractStaticPageContent,
	getStaticPageContent,
	getStaticPageUrl,
	makeSiteRelativeUrlsAbsolute
} from './staticPages';

const staticPageHtml = `<html><body>
	<div id="barcode-scanner-modal"><button>Scan</button></div>
	<div id="main_column">
		<style>.row { display: none; }</style>
		<h1 class="if-empty-dnone"></h1>
		<h1>Privacy</h1>
		<p>&nbsp;</p>
		<p><img src="/images/banner.png" alt="Banner"></p>
		<p><img src="images/relative.png" alt="Relative image"></p>
		<table><tr><td>Cookies</td></tr></table>
		<a href="/terms-of-use">Terms</a>
		<a href="related-page">Related page</a>
		<a href="#contact">Contact</a>
		<a href="https://blog.openfoodfacts.org/">Blog</a>
		<a href="/contribute" class="button round">Join us</a>
		<img src="/images/logo.svg" alt="Logo">
		<img src="https://blog.openfoodfacts.org/photo.png" alt="Photo">
		<script>alert(1)</script>
	</div>
	<script src="https://static.openfoodfacts.org/js/dist/jquery.js"></script>
</body></html>`;

function createContentElement(html: string): Element {
	const body = sanitize(`<div id="content">${html}</div>`, {
		USE_PROFILES: { html: true },
		RETURN_DOM: true
	}) as HTMLElement;
	return body.querySelector('#content')!;
}

describe('makeSiteRelativeUrlsAbsolute', () => {
	it('rebases root-relative and page-relative URLs against the source page', () => {
		const content = createContentElement(
			'<a href="/terms-of-use">Terms</a><a href="related-page">Related</a><img src="images/photo.png">'
		);

		makeSiteRelativeUrlsAbsolute(
			content,
			'https://world.openfoodfacts.org/about/privacy?content_only=1'
		);

		expect(
			content.querySelector('a[href="https://world.openfoodfacts.org/terms-of-use"]')
		).not.toBeNull();
		expect(
			content.querySelector('a[href="https://world.openfoodfacts.org/about/related-page"]')
		).not.toBeNull();
		expect(
			content.querySelector('img[src="https://world.openfoodfacts.org/about/images/photo.png"]')
		).not.toBeNull();
	});

	it('preserves fragment-only and absolute URLs', () => {
		const content = createContentElement(
			'<a href="#contact">Contact</a><a href="https://blog.openfoodfacts.org/post">Blog</a><img src="//cdn.example.org/photo.png">'
		);

		makeSiteRelativeUrlsAbsolute(content, 'https://world.openfoodfacts.org/about/privacy');

		expect(content.querySelector('a[href="#contact"]')).not.toBeNull();
		expect(content.querySelector('a[href="https://blog.openfoodfacts.org/post"]')).not.toBeNull();
		expect(content.querySelector('img[src="//cdn.example.org/photo.png"]')).not.toBeNull();
	});
});

describe('extractStaticPageContent', () => {
	it('rebases responsive image candidates against the localized source page', () => {
		const content = extractStaticPageContent(
			`<div id="main_column"><picture>
				<source type="image/webp" srcset="/images/community.webp">
				<img src="/images/community.png"
					srcset="images/community.png 1x, /images/community-large.png 2x, https://static.openfoodfacts.org/community.png 3x">
			</picture></div>`,
			'https://world-it.openfoodfacts.org/contribuire?content_only=1'
		);

		expect(content).toContain('srcset="https://world-it.openfoodfacts.org/images/community.webp"');
		expect(content).toContain('src="https://world-it.openfoodfacts.org/images/community.png"');
		expect(content).toContain(
			'srcset="https://world-it.openfoodfacts.org/images/community.png 1x, https://world-it.openfoodfacts.org/images/community-large.png 2x, https://static.openfoodfacts.org/community.png 3x"'
		);
	});

	const content =
		extractStaticPageContent(
			staticPageHtml,
			'https://world.openfoodfacts.org/about/privacy?content_only=1'
		) ?? '';

	it('keeps only the main column, without scripts or styles', () => {
		expect(content).toContain('<h1>Privacy</h1>');
		expect(content).toContain('<td>Cookies</td>');
		expect(content).not.toContain('Scan');
		expect(content).not.toContain('<script');
		expect(content).not.toContain('display: none');
	});

	it('rebases relative URLs against the source page and preserves fragments and absolute URLs', () => {
		expect(content).toContain('href="https://world.openfoodfacts.org/terms-of-use"');
		expect(content).toContain('href="https://world.openfoodfacts.org/about/related-page"');
		expect(content).toContain('href="#contact"');
		expect(content).toContain('href="https://blog.openfoodfacts.org/"');
		expect(content).toContain('src="https://world.openfoodfacts.org/images/logo.svg"');
		expect(content).toContain('src="https://world.openfoodfacts.org/about/images/relative.png"');
		expect(content).toContain('src="https://blog.openfoodfacts.org/photo.png"');
	});

	it('styles the main site button links as buttons', () => {
		const classes = content.match(/<a [^>]*class="([^"]*)"[^>]*>Join us/)?.[1].split(' ');
		expect(classes).toEqual(expect.arrayContaining(['btn', 'btn-primary']));
	});

	it('drops empty spacer paragraphs and titles but keeps an image-only paragraph', () => {
		expect(content).not.toContain('<h1 class="if-empty-dnone"></h1>');
		expect(content).not.toMatch(/<p>(&nbsp;|\s)*<\/p>/);
		expect(content).toContain('/images/banner.png');
	});

	it('returns null when the page has no main column', () => {
		expect(extractStaticPageContent('<p>Maintenance</p>')).toBeNull();
	});
});

describe('extractStaticPageContent on the FAQ', () => {
	const card = (id: string, category: string) => `
		<article class="faq-card" id="${id}" data-category="${category}"><details>
			<summary>
				<span class="faq-category-badge"><span class="faq-badge-icon">👤</span> Topic ${category}</span>
				<h3>Question ${id}</h3>
				<div class="faq-summary-actions"><button>Copy link</button></div>
			</summary>
			<div class="faq-answer"><p>Answer ${id}</p>
				<div class="faq-feedback"><button>Yes</button></div>
			</div>
		</details></article>`;
	const faq = createContentElement(
		extractStaticPageContent(
			`<div id="main_column"><div class="faq-wrapper">
				<div class="faq-search-box"><input type="search"></div>
				<div class="faq-toolbar"><a class="faq-tool-btn" href="/suggest">Suggest a question</a><button>Expand all</button></div>
				<main>${card('a1', 'account')}${card('a2', 'account')}${card('b1', 'app')}</main>
			</div></div>`
		) ?? ''
	);

	it('groups the questions under one title per topic, in page order', () => {
		const sections = [...faq.querySelectorAll('section')].map((section) => [
			section.querySelector('h2')?.textContent,
			...[...section.querySelectorAll('.faq-card')].map((question) => question.id)
		]);
		expect(sections).toEqual([
			['👤 Topic account', 'a1', 'a2'],
			['👤 Topic app', 'b1']
		]);
	});

	it('keeps the answers and drops the controls that need the main site scripts', () => {
		expect(faq.querySelector('#a2 summary')?.textContent?.trim()).toBe('Question a2');
		expect(faq.querySelector('#a2 details')?.textContent).toContain('Answer a2');
		expect(faq.querySelector('.faq-toolbar a')?.textContent).toBe('Suggest a question');
		expect(faq.querySelector('button, input')).toBeNull();
	});
});

describe('extractStaticPageContent on the Data page', () => {
	const formUrl = 'https://a5b38e1c.sibforms.com/v2/serve/abc';
	const html =
		extractStaticPageContent(
			`<div id="main_column">
				<ul><li>Read the API documentation</li><li> </li></ul>
				<div class="off-api-donation-card"><div class="off-api-donation-actions">
					<a class="off-api-donation-btn" href="https://donate.openfoodfacts.org/">Donate</a>
				</div></div>
				<div class="off-newsletter-promo">
					<div class="off-newsletter-promo-tag"> 📬 API Updates </div>
					<h3>Stay updated</h3>
					<iframe src="${formUrl}"></iframe>
				</div>
				<iframe src="https://example.org/"></iframe>
				<div class="grid-x"><label for="sdkFilter">Filter</label><input id="sdkFilter"></div>
				<table id="sdkTable">
					<thead><tr><th>Icon</th><th>Language</th><th>Resources</th></tr></thead>
					<tbody><tr><td><i class="devicon-go-plain"></i></td><td>Go</td><td><a href="/go">GitHub</a></td></tr></tbody>
				</table>
			</div>`
		) ?? '';
	const data = createContentElement(html);

	it('replaces the newsletter form with a link to it and drops other iframes', () => {
		const link = data.querySelector(`.off-newsletter-promo a[href="${formUrl}"]`);
		expect(link?.textContent).toBe('Newsletter');
		expect(link?.classList.contains('btn')).toBe(true);
		expect(html).not.toContain('<iframe');
		expect(data.querySelector('.off-newsletter-promo-tag')?.textContent).toContain('API Updates');
	});

	it('keeps every SDK row, without the empty icon column and the filter', () => {
		const rows = [...data.querySelectorAll('#sdkTable tr')].map((row) =>
			[...row.children].map((cell) => cell.textContent)
		);
		expect(rows).toEqual([
			['Language', 'Resources'],
			['Go', 'GitHub']
		]);
		expect(data.querySelector('input, label')).toBeNull();
	});

	it('keeps the first SDK column when it holds no icons', () => {
		const withoutIcons = extractStaticPageContent(
			`<div id="main_column"><table id="sdkTable"><tbody>
				<tr><td>Go</td><td><a href="/go">GitHub</a></td></tr>
			</tbody></table></div>`
		);
		expect(createContentElement(withoutIcons ?? '').querySelector('td')?.textContent).toBe('Go');
	});

	it('styles the donation links as buttons and drops empty list items', () => {
		expect(data.querySelector('.off-api-donation-btn')?.classList.contains('btn')).toBe(true);
		expect(data.querySelectorAll('li')).toHaveLength(1);
	});
});

describe('getStaticPageContent', () => {
	it('returns null when the main site fails or cannot be reached', async () => {
		const failing = vi.fn().mockResolvedValue(new Response(staticPageHtml, { status: 503 }));
		const unreachable = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
		const cutOff = vi
			.fn()
			.mockResolvedValue(
				new Response(new ReadableStream({ start: (stream) => stream.error(new Error('reset')) }))
			);
		expect(await getStaticPageContent(failing, 'privacy', 'en')).toBeNull();
		expect(await getStaticPageContent(unreachable, 'privacy', 'en')).toBeNull();
		expect(await getStaticPageContent(cutOff, 'privacy', 'en')).toBeNull();
	});

	it('returns the cleaned content of a page', async () => {
		const ok = vi.fn().mockResolvedValue(new Response(staticPageHtml));
		expect(await getStaticPageContent(ok, 'privacy', 'it')).toContain('<h1>Privacy</h1>');
		expect(ok.mock.calls[0][0].href).toBe(
			'https://world.openfoodfacts.org/privacy?lc=it&content_only=1'
		);
	});
});

describe('getStaticPageUrl', () => {
	it('preserves parameters for valid pages', () => {
		const url = getStaticPageUrl('privacy', 'fr', true);
		expect(url.searchParams.get('lc')).toBe('fr');
		expect(url.searchParams.get('content_only')).toBe('1');
	});
	it.each(['/evil.example/path', '\\evil.example/path'])('rejects cross-origin ID %s', (id) => {
		expect(() => getStaticPageUrl(id, 'en')).toThrow();
	});
});
