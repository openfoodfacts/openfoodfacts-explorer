import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const prefix = '\0lit-localize-server:';
const serverLocalizePath = resolve(
	fileURLToPath(new URL('.', import.meta.url)),
	'../sveltekit/serverLocalize.ts'
).replaceAll('\\', '/');

/**
 * In the server build only, replaces `configureLocalization` of `@lit/localize` with a version
 * that isolates the locale of each render. The browser keeps the original library.
 *
 * `@lit/localize` must be listed in `ssr.noExternal`, so that Vite resolves its imports.
 */
export function litLocalizeSsrPlugin(): Plugin {
	return {
		name: 'lit-localize-ssr',
		enforce: 'pre',
		async resolveId(source, importer, options) {
			if (source !== '@lit/localize' || !options.ssr || importer?.startsWith(prefix)) return;
			const original = await this.resolve(source, importer, { skipSelf: true });
			if (original) return prefix + original.id;
		},
		load(id) {
			if (!id.startsWith(prefix)) return;
			const original = id.slice(prefix.length);
			const from = (path: string) => JSON.stringify(resolve(dirname(original), path));
			return [
				`export * from ${JSON.stringify(original)};`,
				`import { _installMsgImplementation } from ${from('init/install.js')};`,
				`import { runtimeMsg } from ${from('internal/runtime-msg.js')};`,
				`import { createServerLocalization } from ${JSON.stringify(serverLocalizePath)};`,
				`export const configureLocalization = createServerLocalization(_installMsgImplementation, runtimeMsg);`
			].join('\n');
		}
	};
}
