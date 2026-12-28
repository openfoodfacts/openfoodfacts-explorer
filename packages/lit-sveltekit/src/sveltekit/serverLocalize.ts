import { AsyncLocalStorage } from 'node:async_hooks';

/** Global key under which the server localizer is shared with the SSR handle. */
export const SERVER_LOCALIZER_KEY = Symbol.for('lit-svelte-ssr/localizer');

export type ServerLocalizer = {
	/** Runs a render with `msg()` translating into the given locale. */
	run<T>(locale: string, render: () => Promise<T>): Promise<T>;
};

type LocaleModule = { templates?: unknown };

type LocalizationConfig = {
	sourceLocale: string;
	targetLocales: Iterable<string>;
	loadLocale: (locale: string) => Promise<LocaleModule>;
};

type MsgImplementation = (template: unknown, options?: unknown) => unknown;

/**
 * Builds a server replacement for `configureLocalization` of `@lit/localize`.
 *
 * The original keeps a single active locale per process, so concurrent requests would share it.
 * Here each render reads its translations from its own asynchronous context instead.
 *
 * @param install `_installMsgImplementation` from `@lit/localize`.
 * @param translate `runtimeMsg` from `@lit/localize`.
 */
export function createServerLocalization(
	install: (implementation: MsgImplementation) => void,
	translate: (templates: unknown, template: unknown, options?: unknown) => unknown
) {
	return (config: LocalizationConfig) => {
		const context = new AsyncLocalStorage<{ locale: string; templates: unknown }>();
		const targetLocales = new Set(config.targetLocales);
		const loadedLocales = new Map<string, Promise<LocaleModule>>();

		install((template, options) => translate(context.getStore()?.templates, template, options));

		function load(locale: string): Promise<LocaleModule> {
			let loaded = loadedLocales.get(locale);
			if (!loaded) {
				loaded = config.loadLocale(locale);
				loadedLocales.set(locale, loaded);
				// Retry on the next render if loading failed
				loaded.catch(() => loadedLocales.delete(locale));
			}
			return loaded;
		}

		const localizer: ServerLocalizer = {
			async run(locale, render) {
				// The source locale, and locales without translations, need no templates
				const { templates } = targetLocales.has(locale) ? await load(locale) : {};
				return context.run({ locale, templates }, render);
			}
		};
		Reflect.set(globalThis, SERVER_LOCALIZER_KEY, localizer);

		return {
			getLocale: () => context.getStore()?.locale ?? config.sourceLocale,
			// The locale of a server render comes from `run`, never from a process-wide switch
			setLocale: async () => {}
		};
	};
}
