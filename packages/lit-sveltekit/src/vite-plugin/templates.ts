// JSON strings are valid JavaScript literals. Escape "<" as well so an import
// path cannot terminate the generated Svelte script element.
function literal(value: string): string {
	return JSON.stringify(value).replaceAll('<', '\\u003c');
}

export function componentSource(
	tagName: string,
	adapterImport: string,
	typesImport: string
): string {
	return `<script lang="ts">
	import LitElement from ${literal(adapterImport)};
	import type { WebComponentWrapperProps } from ${literal(typesImport)};

	let props: WebComponentWrapperProps<${literal(tagName)}> = $props();
</script>

<LitElement tag=${literal(tagName)} {...props} />
`;
}

export function declarationsSource(
	moduleName: string,
	typesImport: string,
	components: readonly { tagName: string; componentName: string }[]
): string {
	const declarations = components
		.map(
			({ tagName, componentName }) =>
				`\texport const ${componentName}: Component<WebComponentWrapperProps<${literal(tagName)}>>;`
		)
		.join('\n');
	return `declare module ${literal(moduleName)} {\n\timport type { Component } from 'svelte';\n\timport type { WebComponentWrapperProps } from ${literal(typesImport)};\n${declarations}\n}\n`;
}
