// JSON is a valid JavaScript literal. Escape "<" as well so a value cannot
// terminate the generated Svelte script element.
function literal(value: string | readonly string[]): string {
	return JSON.stringify(value).replaceAll('<', '\\u003c');
}

export function componentSource(
	tagName: string,
	properties: readonly string[],
	adapterImport: string,
	typesImport: string
): string {
	return `<script lang="ts">
	import LitElement from ${literal(adapterImport)};
	import type { WebComponentWrapperProps } from ${literal(typesImport)};

	let props: WebComponentWrapperProps<${literal(tagName)}> = $props();
</script>

<LitElement {...props} tag=${literal(tagName)} litProperties={${literal(properties)}} />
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
