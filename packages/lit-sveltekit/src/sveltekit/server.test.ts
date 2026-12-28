import { describe, expect, it, vi } from 'vitest';
import { createLitSsrHandle } from './server.js';
import { serializeLitSsrState } from './ssrState.js';

const handle = createLitSsrHandle({
	registrationKey: 'server-test',
	registerComponents: async () => {
		const { LitElement, html } = await import('lit');
		class Greeting extends LitElement {
			static properties = { name: {} };
			declare name: string;
			render() {
				return html`<p>Hello ${this.name}</p>`;
			}
		}
		customElements.define('test-greeting', Greeting);
	}
});

/** Sends a page through the handle, in as many pieces as given. */
async function render(...chunks: string[]) {
	let page = '';
	await handle({
		event: {},
		resolve: async (
			_event: unknown,
			options: Parameters<Parameters<typeof handle>[0]['resolve']>[1]
		) => {
			for (const [i, html] of chunks.entries()) {
				page += await options!.transformPageChunk!({ html, done: i === chunks.length - 1 });
			}
			return new Response(page);
		}
	} as unknown as Parameters<typeof handle>[0]);
	return page;
}

const state = serializeLitSsrState({ name: 'Ada' });

describe('createLitSsrHandle', () => {
	it('renders a wrapper whose attributes contain ">"', async () => {
		const page = await render(
			`<main><test-greeting title="a > b" data-lit-ssr="${state}"></test-greeting></main>`
		);

		expect(page).toContain('shadowrootmode="open"');
		expect(page).toMatch(/Hello (<!--[^>]*-->)?Ada/);
		expect(page).toMatch(/^<main><test-greeting .*<\/test-greeting><\/main>$/s);
	});

	it('renders a wrapper split across two chunks', async () => {
		const page = await render('<test-greeting data-lit-', `ssr="${state}"></test-greeting>`);

		expect(page).toMatch(/Hello (<!--[^>]*-->)?Ada/);
	});

	it('leaves elements that did not ask for SSR untouched', async () => {
		const html = '<p>text</p><test-greeting name="Ada"></test-greeting>';

		expect(await render(html)).toBe(html);
	});

	it('keeps the element when it cannot be rendered', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const html = '<test-greeting data-lit-ssr="%"></test-greeting>';

		expect(await render(html)).toBe(html);
		expect(consoleError).toHaveBeenCalled();
		consoleError.mockRestore();
	});
});
