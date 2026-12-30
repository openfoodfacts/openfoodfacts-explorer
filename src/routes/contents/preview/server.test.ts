import { describe, expect, it, vi } from 'vitest';
import { PREVIEW_MAX_CHARACTERS } from '#lib/api/contents.js';
import { renderPreviewDocument } from '#lib/server/contents-preview.js';
import { OPTIONS, POST } from './+server';

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('$app/env/private', () => ({
	CONTENTS_PREVIEW_ORIGINS: new Set(['https://cms.example.org']),
	CONTENTS_REPO: 'example/contents-fork'
}));
vi.mock('#lib/server/contents-preview.js', { spy: true });
vi.mock('../../../app.css?inline', () => ({ default: 'body{}' }));

const ALLOWED = 'https://cms.example.org';
const PREVIEW_URL = 'https://explorer.example.org/contents/preview';

function event(method: string, origin: string | null, body?: string) {
	const headers = new Headers({ 'content-type': 'application/json' });
	if (origin) headers.set('origin', origin);
	return {
		request: new Request(PREVIEW_URL, { method, headers, body }),
		url: new URL(PREVIEW_URL),
		fetch: vi.fn(async () => new Response(null, { status: 404 }))
	} as unknown as Parameters<typeof POST>[0];
}

describe('POST /contents/preview', () => {
	it('renders the page for an allowed origin', async () => {
		const response = await POST(event('POST', ALLOWED, JSON.stringify({ content: '# Hello' })));
		expect(response.status).toBe(200);
		expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED);
		expect(response.headers.get('content-type')).toContain('text/html');
		expect(await response.text()).toContain('Hello');
	});

	it('loads images from the repository in CONTENTS_REPO', async () => {
		const body = JSON.stringify({
			content: '![Photo](/uploads/photo.png)',
			assets_context: {
				repo: 'example/contents-fork',
				branches: ['main'],
				pathMap: { '/uploads': 'static/uploads' }
			}
		});
		const response = await POST(event('POST', ALLOWED, body));
		expect(await response.text()).toContain(
			'https://raw.githubusercontent.com/example/contents-fork/main/static/uploads/photo.png'
		);
	});

	it('returns 400 with CORS headers for a body that is not JSON', async () => {
		const response = await POST(event('POST', ALLOWED, '{not json'));
		expect(response.status).toBe(400);
		expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED);
	});

	it('returns 400 with CORS headers for an invalid request', async () => {
		const response = await POST(event('POST', ALLOWED, JSON.stringify({ content: 3 })));
		expect(response.status).toBe(400);
		expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED);
	});

	it('returns 413 with CORS headers for a text that is too long', async () => {
		const content = 'a'.repeat(PREVIEW_MAX_CHARACTERS + 1);
		const response = await POST(event('POST', ALLOWED, JSON.stringify({ content })));
		expect(response.status).toBe(413);
		expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED);
	});

	it('returns 413 with CORS headers for a page that is too complex', async () => {
		vi.mocked(renderPreviewDocument).mockRejectedValueOnce(
			new RangeError('Maximum call stack size exceeded')
		);
		const response = await POST(event('POST', ALLOWED, JSON.stringify({ content: '# Hello' })));
		expect(response.status).toBe(413);
		expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED);
	});

	it('returns 413 with CORS headers when the rendered page would be too large', async () => {
		vi.mocked(renderPreviewDocument).mockResolvedValueOnce(null);
		const response = await POST(event('POST', ALLOWED, JSON.stringify({ content: '# Hello' })));
		expect(response.status).toBe(413);
		expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED);
	});

	it('returns 500 with CORS headers when the page cannot be rendered', async () => {
		const log = vi.spyOn(console, 'error').mockImplementationOnce(() => {});
		vi.mocked(renderPreviewDocument).mockRejectedValueOnce(new Error('Too deep'));
		const response = await POST(event('POST', ALLOWED, JSON.stringify({ content: '# Hello' })));
		expect(response.status).toBe(500);
		expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED);
		expect(log).toHaveBeenCalledOnce();
	});

	it.each(['https://evil.example.org', null])('refuses origin %s', async (origin) => {
		const response = await POST(event('POST', origin, JSON.stringify({ content: '# Hello' })));
		expect(response.status).toBe(403);
		expect(response.headers.get('access-control-allow-origin')).toBeNull();
	});
});

describe('OPTIONS /contents/preview', () => {
	it('allows the configured origin', async () => {
		const response = await OPTIONS(event('OPTIONS', ALLOWED));
		expect(response.status).toBe(204);
		expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED);
	});

	it('refuses other origins', async () => {
		const response = await OPTIONS(event('OPTIONS', 'https://evil.example.org'));
		expect(response.status).toBe(403);
		expect(response.headers.get('access-control-allow-origin')).toBeNull();
	});
});
