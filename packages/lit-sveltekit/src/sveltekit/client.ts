/**
 * Loads Lit's declarative shadow DOM hydration support, then imports the
 * modules that register the custom elements.
 *
 * Call this from a browser-only lifecycle such as Svelte's `onMount`, and
 * import the component bundle through `loadComponents` so hydration support
 * is installed first.
 *
 * @param loadComponents Callback that imports the custom-element definitions.
 * @returns A promise that resolves when hydration support and the component bundle are loaded.
 */
export async function loadLitComponents(loadComponents: () => Promise<unknown>): Promise<void> {
	await import('@lit-labs/ssr-client/lit-element-hydrate-support.js');
	await loadComponents();
}
