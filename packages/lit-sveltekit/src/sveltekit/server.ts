import type { Handle } from '@sveltejs/kit/hooks';
import type { RequestEvent } from '@sveltejs/kit';
import { SERVER_LOCALIZER_KEY, type ServerLocalizer } from './serverLocalize.js';
import { LIT_SSR_STATE_ATTRIBUTE, parseLitSsrState } from './ssrState.js';
import { splitWebComponentProps } from './splitWebComponentProps.js';

type LitSsrHandleOptions = {
	/** Stable, unique key for this component bundle; registration is cached by this key. */
	registrationKey: string;
	/** Dynamically imports the module that registers this bundle's custom elements. */
	registerComponents: () => Promise<unknown>;
	/**
	 * Language of the components rendered for a request, such as `it`. Needs
	 * `litLocalizeSsrPlugin`; without it components render in their source language.
	 */
	getLocale?: (event: RequestEvent) => string;
};

type LitSsrRuntime = {
	render: typeof import('@lit-labs/ssr').render;
	collectResult: typeof import('@lit-labs/ssr/lib/render-result.js').collectResult;
	LitElementRenderer: typeof import('@lit-labs/ssr').LitElementRenderer;
	html: typeof import('lit/static-html.js').html;
	unsafeStatic: typeof import('lit/static-html.js').unsafeStatic;
};

const customElementName = /^[a-z][a-z0-9._-]*-[a-z0-9._-]+$/;
// A wrapper as Svelte renders it: a custom element without children. Attributes are matched one by
// one because their values can contain ">".
const wrapperElement =
	/<([a-z][a-z0-9._-]*-[a-z0-9._-]+)((?:\s+[^\s"'<>/=]+(?:="[^"]*")?)*)\s*>(?:<!--[^>]*-->)*<\/\1>/gi;
const stateAttributePattern = new RegExp(`\\s${LIT_SSR_STATE_ATTRIBUTE}="([^"]*)"`);
const platformFetch = globalThis.fetch;

let runtimePromise: Promise<LitSsrRuntime> | undefined;
let stateRendererInstalled = false;
let globalSetupQueue = Promise.resolve();
const componentRegistrationsGlobalKey = Symbol.for('lit-svelte-ssr/component-registrations');

function getComponentRegistrations(): Map<string, Promise<void>> {
	let registrations = Reflect.get(globalThis, componentRegistrationsGlobalKey) as
		Map<string, Promise<void>> | undefined;
	if (!registrations) {
		registrations = new Map();
		Reflect.set(globalThis, componentRegistrationsGlobalKey, registrations);
	}
	return registrations;
}

function withBrowserGlobals<T>(task: () => Promise<T>): Promise<T> {
	const next = globalSetupQueue.then(async () => {
		const previousWindow = Reflect.get(globalThis, 'window');
		const previousMatchMedia = Reflect.get(globalThis, 'matchMedia');
		Reflect.set(globalThis, 'window', globalThis);
		if (!Reflect.get(globalThis.document, 'documentElement')) {
			Object.defineProperty(globalThis.document, 'documentElement', {
				configurable: true,
				value: {}
			});
		}
		if (previousMatchMedia === undefined) {
			Reflect.set(
				globalThis,
				'matchMedia',
				() =>
					({
						matches: false,
						addEventListener() {},
						removeEventListener() {}
					}) as unknown as MediaQueryList
			);
		}

		try {
			return await task();
		} finally {
			if (previousWindow === undefined) Reflect.deleteProperty(globalThis, 'window');
			else Reflect.set(globalThis, 'window', previousWindow);

			if (previousMatchMedia === undefined) Reflect.deleteProperty(globalThis, 'matchMedia');
			else Reflect.set(globalThis, 'matchMedia', previousMatchMedia);
		}
	});
	globalSetupQueue = next.then(
		() => undefined,
		() => undefined
	);
	return next;
}

function applyState(element: HTMLElement, encodedState: string): void {
	const component = customElements.get(element.localName) as
		(CustomElementConstructor & { elementProperties?: Map<PropertyKey, unknown> }) | undefined;
	// The state comes from the page HTML: only set what the registered component declares
	const { properties, attributes } = splitWebComponentProps(
		[...(component?.elementProperties?.keys() ?? [])],
		parseLitSsrState(encodedState)
	);
	element.removeAttribute(LIT_SSR_STATE_ATTRIBUTE);

	for (const [name, value] of Object.entries(attributes)) {
		if (
			!/^[a-zA-Z_:][a-zA-Z0-9_.:-]*$/.test(name) ||
			name.toLowerCase().startsWith('on') ||
			typeof value === 'function' ||
			value == null ||
			value === false
		) {
			continue;
		}
		element.setAttribute(name, value === true ? '' : String(value));
	}

	for (const [name, value] of Object.entries(properties)) {
		Reflect.set(element, name, value);
	}
}

async function getRuntime(): Promise<LitSsrRuntime> {
	if (!runtimePromise) {
		runtimePromise = (async () => {
			await import('@lit-labs/ssr/lib/install-global-dom-shim.js');
			// Lit's DOM shim installs node-fetch globally. Keep SvelteKit's fetch wrapper,
			// which accepts the platform Request objects passed by load functions.
			globalThis.fetch = platformFetch;

			return withBrowserGlobals(async () => {
				const [{ render, LitElementRenderer }, { collectResult }, { html, unsafeStatic }] =
					await Promise.all([
						import('@lit-labs/ssr'),
						import('@lit-labs/ssr/lib/render-result.js'),
						import('lit/static-html.js')
					]);

				if (!stateRendererInstalled) {
					LitElementRenderer.renderOptions.unshift((element) => {
						const encodedState = element.getAttribute(LIT_SSR_STATE_ATTRIBUTE);
						if (encodedState) applyState(element, encodedState);
						return undefined;
					});
					stateRendererInstalled = true;
				}

				return { render, collectResult, LitElementRenderer, html, unsafeStatic };
			});
		})().catch((error: unknown) => {
			runtimePromise = undefined;
			throw error;
		});
	}

	return runtimePromise;
}

async function ensureComponents(
	registrationKey: string,
	registerComponents: LitSsrHandleOptions['registerComponents']
): Promise<void> {
	const componentRegistrations = getComponentRegistrations();
	const existing = componentRegistrations.get(registrationKey);
	if (existing) return existing;

	const registration = withBrowserGlobals(async () => {
		await registerComponents();
	});
	componentRegistrations.set(registrationKey, registration);
	try {
		await registration;
	} catch (error) {
		if (componentRegistrations.get(registrationKey) === registration) {
			componentRegistrations.delete(registrationKey);
		}
		throw error;
	}
}

async function renderLitElementSsr(
	tagName: string,
	encodedState: string,
	registrationKey: string,
	registerComponents: LitSsrHandleOptions['registerComponents'],
	locale: string | undefined
): Promise<string> {
	if (!customElementName.test(tagName)) throw new Error(`Invalid custom element name: ${tagName}`);
	const runtime = await getRuntime();
	await ensureComponents(registrationKey, registerComponents);

	const staticTagName = runtime.unsafeStatic(tagName);
	const template = runtime.html`<${staticTagName} data-lit-ssr-rendered data-lit-ssr=${encodedState}></${staticTagName}>`;
	const render = () => runtime.collectResult(runtime.render(template));
	// Set when the component bundle configured `@lit/localize` through the Vite plugin
	const localizer = Reflect.get(globalThis, SERVER_LOCALIZER_KEY) as ServerLocalizer | undefined;
	const rendered = await (localizer && locale ? localizer.run(locale, render) : render());
	// Lit wraps the element in its own comment markers, which break Svelte's hydration.
	// Keep only the element: the markers inside its shadow root are still there for Lit.
	const closingTag = `</${tagName}>`;
	return rendered.slice(
		rendered.indexOf(`<${tagName}`),
		rendered.lastIndexOf(closingTag) + closingTag.length
	);
}

function createPageTransform(options: LitSsrHandleOptions, event: RequestEvent) {
	let page = '';

	return async ({ html, done }: { html: string; done: boolean }): Promise<string> => {
		// SvelteKit passes the page in one piece today, but its contract allows several
		page += html;
		if (!done) return '';

		let output = '';
		let copied = 0;
		for (const match of page.matchAll(wrapperElement)) {
			const [element, name, attributes] = match;
			const state = attributes.match(stateAttributePattern)?.[1];
			if (!state) continue;

			output += page.slice(copied, match.index);
			copied = match.index + element.length;
			try {
				output += await renderLitElementSsr(
					name,
					state,
					options.registrationKey,
					options.registerComponents,
					// Read while rendering: later handles may have set what it depends on
					options.getLocale?.(event)
				);
			} catch (error) {
				console.error(`Lit SSR failed for <${name}>; keeping the client-rendered element.`, error);
				output += element;
			}
		}

		return output + page.slice(copied);
	};
}

/**
 * Creates a SvelteKit handle that server-renders opted-in Lit wrapper elements.
 *
 * The handle transforms wrappers that include the generated SSR state marker.
 * Their component bundle is imported on the first such render and registered
 * once per `registrationKey`. If Lit cannot render an element, the handle logs
 * the error and keeps the client-rendered element in the response.
 *
 * Pass the returned handle to SvelteKit's `sequence()` alongside any existing
 * handles. A wrapper must also receive its `ssr` prop to opt into SSR.
 *
 * @param options Bundle registration key and lazy component-registration callback.
 * @returns A SvelteKit request handle that adds Lit SSR to page rendering.
 */
export function createLitSsrHandle(options: LitSsrHandleOptions): Handle {
	return async ({ event, resolve }) => {
		const transformPageChunk = createPageTransform(options, event);
		return resolve(event, { transformPageChunk });
	};
}
