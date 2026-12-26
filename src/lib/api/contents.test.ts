import { describe, expect, it, vi } from 'vitest';
import { parseMarkdown } from '#lib/content/markdown.js';
import {
	collectImageUrls,
	confinedRawFileUrl,
	isInlineImage,
	hasTooMuchText,
	isTooLong,
	isValidBranch,
	mapAssetPath,
	parsePreviewRequest,
	PREVIEW_MAX_BYTES,
	PREVIEW_MAX_CHARACTERS,
	PREVIEW_MAX_LINES,
	repeatsTooMuch,
	resolveAssetUrls
} from './contents';

const CONTENTS_REPO = 'openfoodfacts/openfoodfacts-contents';
const RAW = `https://raw.githubusercontent.com/${CONTENTS_REPO}`;

function fakeFetch(files: Record<string, string>) {
	return vi.fn(async (input: string | URL | Request) => {
		const url = String(input);
		return url in files ? new Response(files[url]) : new Response('Not found', { status: 404 });
	}) as unknown as typeof fetch;
}

describe('parsePreviewRequest', () => {
	const parse = (value: unknown) => parsePreviewRequest(value, CONTENTS_REPO);
	const context = {
		repo: CONTENTS_REPO,
		branches: ['cms/pages/discover', 'main'],
		pathMap: { '/uploads/': 'static/uploads/' }
	};

	it('accepts the body the CMS sends', () => {
		expect(parse({ content: '# Hi', assets_context: context })).toEqual({
			content: '# Hi',
			assets_context: context
		});
		expect(parse({ content: '# Hi' })).toEqual({ content: '# Hi' });
	});

	it('rejects a body without content', () => {
		expect(parse(null)).toBeTypeOf('string');
		expect(parse({ content: 3 })).toBeTypeOf('string');
	});

	it('drops the image context of another repository', () => {
		expect(parse({ content: 'x', assets_context: { ...context, repo: 'a/b' } })).toEqual({
			content: 'x'
		});
	});

	it('rejects an image context without a repository', () => {
		expect(parse({ content: 'x', assets_context: { ...context, repo: undefined } })).toBeTypeOf(
			'string'
		);
	});

	it('rejects unsafe branch names and keeps at most three branches', () => {
		expect(parse({ content: 'x', assets_context: { ...context, branches: ['../x'] } })).toBeTypeOf(
			'string'
		);
		const many = parse({
			content: 'x',
			assets_context: { ...context, branches: ['a', 'b', 'c', 'd'] }
		});
		expect(typeof many !== 'string' && many.assets_context?.branches).toEqual(['a', 'b', 'c']);
	});

	it('drops path map entries with encoded or traversing folders', () => {
		const result = parse({
			content: 'x',
			assets_context: {
				...context,
				pathMap: { '/a/': '%2e%2e/%2e%2e/%2e%2e/other/repo/main', '/b/': 'x/../../y', '/c/': 'ok' }
			}
		});
		expect(typeof result !== 'string' && result.assets_context?.pathMap).toEqual({ '/c/': 'ok' });
	});

	it('rejects very long branch names and drops very long folders', () => {
		const long = 'a'.repeat(256);
		expect(
			parse({ content: 'x', assets_context: { ...context, branches: ['main', long] } })
		).toBeTypeOf('string');
		const pathMap = { '/a/': long, [`/${long}/`]: 'b', '/c/': long.slice(1) };
		const result = parse({ content: 'x', assets_context: { ...context, pathMap } });
		expect(typeof result !== 'string' && result.assets_context?.pathMap).toEqual({
			'/c/': long.slice(1)
		});
	});

	it('keeps at most ten path map entries', () => {
		const pathMap = Object.fromEntries(
			Array.from({ length: 50 }, (_, i) => [`/p${i}/`, `static/p${i}`])
		);
		const result = parse({ content: 'x', assets_context: { ...context, pathMap } });
		expect(
			Object.keys((typeof result !== 'string' && result.assets_context?.pathMap) || {})
		).toHaveLength(10);
	});

	it('drops path map entries that point outside the repository', () => {
		const result = parse({
			content: 'x',
			assets_context: { ...context, pathMap: { '/uploads/': '../secret', '/img/': 'static/img' } }
		});
		expect(typeof result !== 'string' && result.assets_context?.pathMap).toEqual({
			'/img/': 'static/img'
		});
	});
});

describe('isTooLong', () => {
	it('limits characters and lines, whatever the line endings', () => {
		expect(isTooLong('a'.repeat(PREVIEW_MAX_CHARACTERS))).toBe(false);
		expect(isTooLong('a'.repeat(PREVIEW_MAX_CHARACTERS + 1))).toBe(true);
		expect(isTooLong('\r\n'.repeat(PREVIEW_MAX_LINES - 1))).toBe(false);
		for (const ending of ['\n', '\r\n', '\r']) {
			expect(isTooLong(ending.repeat(PREVIEW_MAX_LINES))).toBe(true);
		}
	});

	it('leaves out inlined images', () => {
		const data = 'A'.repeat(PREVIEW_MAX_CHARACTERS);
		expect(isTooLong(`![new](data:image/png;base64,${data})`)).toBe(false);
		expect(isTooLong(`![new](data:image/svg+xml;base64,${data})`)).toBe(false);
	});

	it('counts everything but the data of an inlined image', () => {
		expect(isTooLong('[data:image/png;base64,A'.repeat(PREVIEW_MAX_CHARACTERS / 20))).toBe(true);
	});
});

describe('hasTooMuchText', () => {
	const image = `data:image/png;base64,${'A'.repeat(PREVIEW_MAX_CHARACTERS)}`;
	const check = (text: string) => hasTooMuchText(text, parseMarkdown(text));

	it('leaves out the data of inlined images', () => {
		expect(check(`# Title\n\n![new](${image})\n\n![again](${image})`)).toBe(false);
		expect(check(`![new][x] ![again][x]\n\n[x]: ${image}`)).toBe(false);
	});

	it.each([
		['text', image],
		['inline code', `\`${image}\``],
		['a code block', `\`\`\`\n![new](${image})\n\`\`\``],
		['a link', `[text](${image})`],
		['alternative text', `![${image}](/uploads/a.png)`],
		['an unused definition', `[x]: ${image}`],
		['a definition used by a link', `[text][x]\n\n[x]: ${image}`]
	])('counts data that is only in %s', (_, text) => {
		expect(isTooLong(text)).toBe(false);
		expect(check(text)).toBe(true);
	});

	it('counts a definition once, however often it is used', () => {
		const text = 'a'.repeat(PREVIEW_MAX_CHARACTERS);
		expect(check(`${text}\n\n${'![new][x] '.repeat(9)}\n\n[x]: ${image}`)).toBe(true);
	});
});

describe('repeatsTooMuch', () => {
	const check = (text: string, resolveImage: (url: string) => string | null = (url) => url) =>
		repeatsTooMuch(parseMarkdown(text), resolveImage, 'https://example.org/');
	/** Parsing megabytes is slow in tests, so the address takes the place of LONG afterwards */
	const checkWith = (address: string, text: string) => {
		const tree = JSON.stringify(parseMarkdown(text)).replaceAll('LONG', address);
		return repeatsTooMuch(JSON.parse(tree), (url) => url, 'https://example.org/');
	};
	const longUrl = `https://example.org/${'a'.repeat(PREVIEW_MAX_BYTES / 100)}`;

	it('allows a long address that is used a few times', () => {
		const links = '[text][x] '.repeat(50);
		expect(check(`${links}\n\n[x]: ${longUrl}`)).toBe(false);
	});

	it('refuses addresses and titles that are repeated until the page is huge', () => {
		const links = '[text][x] '.repeat(100);
		const images = '![photo][y] '.repeat(100);
		const title = `[y]: https://example.org/a.png "${'t'.repeat(PREVIEW_MAX_BYTES / 100)}"`;
		expect(check(`${links}\n\n[x]: ${longUrl}`)).toBe(true);
		expect(check(`${images}\n\n${title}`)).toBe(true);
	});

	it('ignores definitions that nothing uses', () => {
		const definitions = Array.from({ length: 200 }, (_, i) => `[d${i}]: LONG`).join('\n');
		expect(checkWith(longUrl, definitions)).toBe(false);
		expect(checkWith(longUrl, `${'[text][d0] '.repeat(101)}\n\n${definitions}`)).toBe(true);
	});

	it('counts addresses as they are written in the HTML', () => {
		const accents = `https://example.org/${'é'.repeat(PREVIEW_MAX_BYTES / 500)}`;
		expect(check(`${'[text][x] '.repeat(100)}\n\n[x]: ${accents}`)).toBe(true);
	});

	it('counts what an image address turns into, unless the image is hidden', () => {
		const images = '![photo](/uploads/a.png) '.repeat(100);
		expect(check(images)).toBe(false);
		expect(check(images, () => longUrl)).toBe(true);
		expect(check(`${'![photo][x] '.repeat(100)}\n\n[x]: ${longUrl}`, () => null)).toBe(false);
	});

	it('counts an address that is not shown but has to be read for every link', () => {
		expect(check(`${'[text][x] '.repeat(101)}\n\n[x]: other:${longUrl}`)).toBe(true);
	});

	it('counts an inlined image each time a reference repeats it', () => {
		const image = `data:image/png;base64,${'A'.repeat(PREVIEW_MAX_BYTES * 0.6)}`;
		expect(checkWith(image, '![a](LONG) ![b](LONG)')).toBe(false);
		expect(checkWith(image, '![a][x]\n\n[x]: LONG')).toBe(false);
		expect(checkWith(image, '![a][x] ![b][x]\n\n[x]: LONG')).toBe(true);
	});
});

describe('images', () => {
	it('collects image URLs, including reference definitions', () => {
		const tree = parseMarkdown('![a](/uploads/a.png)\n\n![b][b]\n\n[b]: /uploads/b.png');
		expect([...collectImageUrls(tree)]).toEqual(['/uploads/a.png', '/uploads/b.png']);
	});

	it('leaves out definitions that only links use', () => {
		const docs = Array.from({ length: 30 }, (_, i) => `[d${i}]: /uploads/doc${i}.pdf`).join('\n');
		const links = Array.from({ length: 30 }, (_, i) => `[doc][d${i}]`).join(' ');
		const tree = parseMarkdown(`${links}\n\n${docs}\n\n![Photo](/uploads/photo.png)`);
		expect([...collectImageUrls(tree)]).toEqual(['/uploads/photo.png']);
	});

	it('uses the first definition for a repeated image reference', () => {
		const tree = parseMarkdown('![p][p]\n\n[p]: /uploads/first.png\n[p]: /uploads/second.png');
		expect([...collectImageUrls(tree)]).toEqual(['/uploads/first.png']);
	});

	it('maps CMS paths to repository paths', () => {
		const map = { '/uploads/': 'static/uploads' };
		expect(mapAssetPath('/uploads/2026/11/a.png', map)).toBe('static/uploads/2026/11/a.png');
		expect(mapAssetPath('/uploads/../.env', map)).toBeNull();
		expect(mapAssetPath('/uploads/%2e%2e/%2E%2E/x.png', map)).toBeNull();
		expect(mapAssetPath('/uploads/a.png?x=1', map)).toBeNull();
		expect(mapAssetPath('https://example.com/a.png', map)).toBeNull();
	});

	it('matches the CMS media folder only at a folder boundary', () => {
		const map = { '/uploads': 'static/uploads' };
		expect(mapAssetPath('/uploads/photo.png', map)).toBe('static/uploads/photo.png');
		expect(mapAssetPath('/uploads-archive/photo.png', map)).toBeNull();
		expect(
			mapAssetPath('/uploads-archive/photo.png', { '/uploads/': 'static/uploads' })
		).toBeNull();
	});

	it('uses the longest public folder that matches', () => {
		const map = { '/uploads': 'static/uploads', '/uploads/2026': 'archive/2026' };
		expect(mapAssetPath('/uploads/2026/a.png', map)).toBe('archive/2026/a.png');
		expect(mapAssetPath('/uploads/a.png', map)).toBe('static/uploads/a.png');
	});

	it('uses the draft branch when it has the image, and main otherwise', async () => {
		const fetch = fakeFetch({ [`${RAW}/cms/pages/data/static/uploads/new.png`]: '' });
		const resolved = await resolveAssetUrls(fetch, ['/uploads/new.png', '/uploads/old.png'], {
			repo: CONTENTS_REPO,
			branches: ['cms/pages/data', 'main'],
			pathMap: { '/uploads/': 'static/uploads/' }
		});
		expect(resolved.get('/uploads/new.png')).toBe(`${RAW}/cms/pages/data/static/uploads/new.png`);
		expect(resolved.get('/uploads/old.png')).toBe(`${RAW}/main/static/uploads/old.png`);
	});

	it('never resolves an image outside the repository and branch', async () => {
		const resolved = await resolveAssetUrls(fakeFetch({}), ['/a/x.png'], {
			repo: CONTENTS_REPO,
			branches: ['main'],
			pathMap: { '/a/': '%2e%2e/%2e%2e/%2e%2e/other/repo/main' }
		});
		expect(resolved.size).toBe(0);
		expect(confinedRawFileUrl(CONTENTS_REPO, 'main', 'static/a.png')).toBe(
			`${RAW}/main/static/a.png`
		);
		expect(confinedRawFileUrl(CONTENTS_REPO, 'main', '%2e%2e/%2e%2e/%2e%2e/x/y/z.png')).toBeNull();
	});

	it('looks up at most 30 images, whatever the request size', async () => {
		const fetch = fakeFetch({});
		const urls = Array.from({ length: 4000 }, (_, i) => `/uploads/${i}.png`);
		const pathMap = Object.fromEntries(
			Array.from({ length: 4000 }, (_, i) => [`/nope${i}/`, 'static/nope'])
		);
		const started = performance.now();
		const resolved = await resolveAssetUrls(fetch, urls, {
			repo: CONTENTS_REPO,
			branches: ['cms/pages/data', 'main'],
			pathMap: { '/uploads/': 'static/uploads', ...pathMap }
		});
		expect(performance.now() - started).toBeLessThan(500);
		expect(resolved.size).toBe(30);
		expect(fetch).toHaveBeenCalledTimes(30);
	});

	it('only allows inline raster images', () => {
		expect(isInlineImage('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
		expect(isInlineImage('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
		expect(isInlineImage('data:text/html;base64,PGgxPg==')).toBe(false);
	});

	it('checks branch names', () => {
		expect(isValidBranch('cms/pages/who-we-are')).toBe(true);
		expect(isValidBranch('../main')).toBe(false);
		expect(isValidBranch('/main')).toBe(false);
	});
});
