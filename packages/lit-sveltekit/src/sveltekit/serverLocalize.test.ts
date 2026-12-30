import { describe, expect, it } from 'vitest';
import { createServerLocalization, SERVER_LOCALIZER_KEY } from './serverLocalize.js';
import type { ServerLocalizer } from './serverLocalize.js';

describe('server localization', () => {
	it('keeps each overlapping render in its own locale', async () => {
		let msg: (text: unknown) => unknown = (text) => text;
		const configure = createServerLocalization(
			(implementation) => (msg = implementation),
			(templates, text) =>
				(templates as Record<string, unknown> | undefined)?.[String(text)] ?? text
		);
		configure({
			sourceLocale: 'en',
			targetLocales: ['it', 'fr'],
			loadLocale: async (locale) => ({ templates: { hello: `hello-${locale}` } })
		});
		const localizer = Reflect.get(globalThis, SERVER_LOCALIZER_KEY) as ServerLocalizer;

		const renderLater = (delay: number) => async () => {
			await new Promise((resolve) => setTimeout(resolve, delay));
			return msg('hello');
		};

		await expect(
			Promise.all([
				localizer.run('it', renderLater(10)),
				localizer.run('fr', renderLater(0)),
				localizer.run('en', renderLater(5))
			])
		).resolves.toEqual(['hello-it', 'hello-fr', 'hello']);
	});
});
