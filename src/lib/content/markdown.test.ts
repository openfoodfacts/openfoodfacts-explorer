import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import MarkdownContent from './MarkdownContent.svelte';
import {
	calloutType,
	collectHeadingIds,
	parseMarkdown,
	safeImageUrl,
	safeUrl,
	toPlainText
} from './markdown';

const BASE = 'https://world.openfoodfacts.org';

function html(source: string, headingOffset = 1) {
	const { body } = render(MarkdownContent, { props: { source, base: BASE, headingOffset } });
	// Drop Svelte's hydration markers so assertions read like plain HTML
	return body.replace(/<!--[^>]*-->/g, '');
}

describe('safeUrl', () => {
	it('keeps http, https, mailto and in-page links', () => {
		expect(safeUrl('https://example.org/a')).toBe('https://example.org/a');
		expect(safeUrl('mailto:contact@openfoodfacts.org')).toBe('mailto:contact@openfoodfacts.org');
		expect(safeUrl('#top')).toBe('#top');
	});

	it('resolves site-relative links against the base', () => {
		expect(safeUrl('/terms-of-use', BASE)).toBe('https://world.openfoodfacts.org/terms-of-use');
	});

	it('rejects script and data URLs', () => {
		expect(safeUrl('javascript:alert(1)')).toBeNull();
		expect(safeUrl(' JavaScript:alert(1)', BASE)).toBeNull();
		expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
	});

	it('only accepts HTTPS images', () => {
		expect(safeImageUrl('http://example.org/a.png')).toBeNull();
		expect(safeImageUrl('/images/logo.svg', BASE)).toBe(
			'https://world.openfoodfacts.org/images/logo.svg'
		);
	});
});

describe('parseMarkdown', () => {
	it('reads :::name[label]{attributes} blocks as directives', () => {
		const tree = parseMarkdown(':::callout[Good to know]{type=warning}\nCheck the label.\n:::');
		const directive = tree.children[0];
		expect(directive.type).toBe('containerDirective');
		expect(directive.type === 'containerDirective' && directive.attributes?.type).toBe('warning');
		expect(toPlainText(tree)).toContain('Check the label.');
	});

	it('falls back to an info callout for unknown types', () => {
		expect(calloutType('danger')).toBe('info');
		expect(calloutType('success')).toBe('success');
	});
});

describe('MarkdownContent', () => {
	it('renders common Markdown', () => {
		const body = html('Some **bold** and a [link](/discover).\n\n- one\n- two');
		expect(body).toContain('<strong>bold</strong>');
		expect(body).toContain('href="https://world.openfoodfacts.org/discover"');
		expect(body).toMatch(/<ul[^>]*>.*<li>.*one.*<\/li>/s);
	});

	it('never renders raw HTML from the source', () => {
		const body = html(
			'Hello <script>alert(1)</script> <img src=x onerror=alert(1)>\n\n<iframe src="https://evil.example"></iframe>'
		);
		expect(body).not.toContain('<script');
		expect(body).not.toContain('onerror');
		expect(body).not.toContain('<iframe');
		expect(body).toContain('Hello');
	});

	it('drops unsafe links but keeps their text', () => {
		const body = html('[click me](javascript:alert(1))');
		expect(body).not.toContain('javascript:');
		expect(body).toContain('click me');
	});

	it('opens external links in a new tab', () => {
		const body = html('[Crowdin](https://translate.openfoodfacts.org)');
		expect(body).toContain('target="_blank"');
		expect(body).toContain('rel="noopener noreferrer"');
	});

	it('shifts headings under the page headings', () => {
		expect(html('# Title')).toContain('<h2 id="title">');
		expect(html('## Section', 2)).toContain('<h4 id="section">');
		expect(html('###### Deep', 3)).toContain('<h6 id="deep">');
	});

	it('adds paragraphs to list items only when blank lines separate them', () => {
		const tight = html('- one\n- **two**\n  - three');
		expect(tight).toMatch(/<li>\s*one\s*<\/li>/);
		expect(tight).not.toContain('<p>');
		expect(html('- one\n\n- two')).toMatch(/<li>\s*<p>one<\/p>\s*<\/li>/);
	});

	it('keeps the text of a task next to its checkbox', () => {
		const checkbox = '<input type="checkbox"[^>]*>';
		expect(html('- [x] done')).toMatch(new RegExp(`${checkbox}\\s*done`));
		expect(html('- [x] done\n\n  More\n\n- [ ] to do')).toMatch(
			new RegExp(`${checkbox}\\s*done\\s*<p>More</p>`)
		);
	});

	it('renders GitHub tables', () => {
		const body = html('| Score | Meaning |\n| --- | --- |\n| A | Best |');
		expect(body).toContain('<th');
		expect(body).toMatch(/<td[^>]*>.*A.*<\/td>/s);
	});

	it('renders callouts, cards and buttons with the design system classes', () => {
		const body = html(
			[
				':::callout[Good to know]{type=warning}',
				'Check the label.',
				':::',
				'',
				'::::cards',
				':::card[Scan]',
				'Use the app.',
				':::',
				'::::',
				'',
				'::button[Download the data]{href=/data}'
			].join('\n')
		);
		expect(body).toContain('alert-warning');
		expect(body).toContain('Good to know');
		expect(body).toContain('class="card ');
		expect(body).toContain('Scan');
		expect(body).toMatch(/class="btn btn-primary" href="https:\/\/world.openfoodfacts.org\/data"/);
	});

	it('keeps colons in prose that look like inline directives', () => {
		const body = html('Email us at e-mail:contact@openfoodfacts.org or at 10:30 [note]:x{y=1}.');
		expect(body).toContain('e-mail:contact@openfoodfacts.org');
		expect(body).toContain('10:30');
		expect(body).toContain('[note]:x{y=1}');
	});

	it('keeps the content of unknown components', () => {
		const body = html(':::carousel\nInside\n:::');
		expect(body).toContain('Inside');
		expect(body).not.toContain('carousel');
	});

	it('keeps the label of unknown components', () => {
		const body = html(':::carousel[Gallery]\nInside\n:::');
		expect(body).toContain('<p>Gallery</p>');
		expect(body).toContain('Inside');
	});

	it('shows the label of known components once', () => {
		const body = html(':::callout[Note]\nText\n:::');
		expect(body.match(/Note/g)).toHaveLength(1);
	});

	it('joins formatted words in button labels without adding spaces', () => {
		expect(html('::button[Down**load**]{href=/data}')).toContain('>Download</a>');
		expect(html('::button[Get the data]{href=/data}')).toContain('>Get the data</a>');
	});

	it('keeps literal directives in button labels', () => {
		expect(html('::button[Contact:team]{href=https://example.org}')).toContain('>Contact:team</a>');
	});

	it('gives headings ids that in-page links can target', () => {
		const body = html('[Go](#section)\n\n## Section\n\n## Section\n\n## Who *we* are?');
		expect(body).toContain('href="#section"');
		expect(body).toContain('<h3 id="section">');
		expect(body).toContain('<h3 id="section-1">');
		expect(body).toContain('<h3 id="who-we-are">');
	});

	it('numbers repeated headings without clashing with literal suffixes', () => {
		const ids = [...collectHeadingIds(parseMarkdown('# A\n\n# A-1\n\n# A\n\n# A')).values()];
		expect(ids).toEqual(['a', 'a-1', 'a-2', 'a-3']);
	});

	it('numbers many repeated headings quickly', () => {
		const tree = parseMarkdown('## Section\n\n'.repeat(8000));
		const start = performance.now();
		const ids = collectHeadingIds(tree);
		expect(performance.now() - start).toBeLessThan(500);
		expect([...ids.values()].at(-1)).toBe('section-7999');
	});

	it('prefixes in-page links when a fragment base is given', () => {
		const { body } = render(MarkdownContent, {
			props: {
				source: '[Go](#section)\n\n::button[Top]{href=#top}\n\n[Site](/data)',
				base: BASE,
				fragmentBase: 'about:srcdoc'
			}
		});
		expect(body).toContain('href="about:srcdoc#section"');
		expect(body).toContain('href="about:srcdoc#top"');
		expect(body).toContain('href="https://world.openfoodfacts.org/data"');
	});

	it('shows the label of a cards grid', () => {
		const labelled = html('::::cards[Ways to help]\n:::card[Scan]\nUse the app.\n:::\n::::');
		expect(labelled).toMatch(/<p[^>]*>Ways to help<\/p>/);
		expect(labelled).toContain('Scan');
		expect(html('::::cards\n:::card[Scan]\n:::\n::::')).toContain(
			'<div class="not-prose my-6 grid'
		);
	});

	it('opens external button links in a new tab and keeps in-page ones', () => {
		const external = html('::button[Visit]{href=https://example.org}');
		expect(external).toContain('target="_blank"');
		expect(external).toContain('rel="noopener noreferrer"');
		const local = html('::button[Top]{href=#top}');
		expect(local).toContain('href="#top"');
		expect(local).not.toContain('target=');
	});

	it('resolves reference links and images', () => {
		const body = html(
			'[Read][page] and ![Photo][photo]\n\n[page]: https://example.org\n[photo]: https://example.org/a.png'
		);
		expect(body).toContain('href="https://example.org/"');
		expect(body).toContain('src="https://example.org/a.png"');
	});

	it('keeps unresolved or unsafe references inert', () => {
		const body = html('[Read][missing] and [Bad][bad]\n\n[bad]: javascript:alert(1)');
		expect(body).not.toContain('href=');
		expect(body).toContain('Read');
		expect(body).toContain('Bad');
	});
});
