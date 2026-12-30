import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { componentSource, declarationsSource } from './templates.ts';

const customElementName = /^[a-z][a-z0-9._-]*-[a-z0-9._-]+$/;
const componentIdentifier = /^[$A-Z_a-z][$\w]*$/;
export const virtualModuleName = 'virtual:lit-svelte/components';
export const outputDirectory = '.svelte-kit/generated/lit-svelte';
const pluginDirectory = fileURLToPath(new URL('.', import.meta.url));

export type LitSvelteWrapperSource = {
	/** Path to the source package's Custom Elements Manifest, relative to the Vite root. */
	manifestPath: string;
	/** Prefix added to the component name and generated Svelte wrapper filename. */
	componentPrefix?: string;
};

type CustomElementsManifest = {
	modules?: Array<{
		declarations?: Array<{
			customElement?: boolean;
			tagName?: string;
			name?: string;
			members?: CustomElementMember[];
		}>;
	}>;
};

type CustomElementMember = {
	kind: string;
	name: string;
	privacy?: 'public' | 'protected' | 'private';
	static?: boolean;
	readonly?: boolean;
};

type GeneratedComponent = {
	tagName: string;
	componentName: string;
	fileName: string;
	properties: string[];
};

function relativeModuleSpecifier(fromDirectory: string, targetPath: string): string {
	const path = relative(fromDirectory, targetPath).split(sep).join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

function getComponentName(tag: string, declaredName?: string): string {
	if (declaredName) return declaredName;
	return tag
		.split(/[^a-zA-Z0-9_$]+/)
		.filter(Boolean)
		.map((part) => part[0].toUpperCase() + part.slice(1))
		.join('');
}

/** The fields a consumer of the component can assign to. */
function getPropertyNames(members: readonly CustomElementMember[]): string[] {
	return members
		.filter(
			(member) =>
				member.kind === 'field' &&
				!member.static &&
				!member.readonly &&
				(member.privacy ?? 'public') === 'public'
		)
		.map((member) => member.name);
}

async function writeIfChanged(filePath: string, content: string): Promise<void> {
	let current: string | undefined;
	try {
		current = await readFile(filePath, 'utf8');
	} catch {
		// The generated file does not exist yet.
	}
	if (current !== content) await writeFile(filePath, content, 'utf8');
}

export async function generateLitSvelteComponents(
	projectRoot: string,
	sources: readonly LitSvelteWrapperSource[]
): Promise<GeneratedComponent[]> {
	const directory = resolve(projectRoot, outputDirectory);
	const components: GeneratedComponent[] = [];
	const tags = new Set<string>();
	const componentNames = new Set<string>();

	for (const source of sources) {
		const manifestFilePath = resolve(projectRoot, source.manifestPath);
		const manifest = JSON.parse(await readFile(manifestFilePath, 'utf8')) as CustomElementsManifest;

		for (const module of manifest.modules ?? []) {
			for (const declaration of module.declarations ?? []) {
				if (!declaration.customElement || !declaration.tagName) continue;
				const { tagName } = declaration;
				if (!customElementName.test(tagName)) {
					throw new Error(`Invalid custom-element tag in manifest: ${tagName}`);
				}
				if (tags.has(tagName)) {
					throw new Error(`Duplicate custom-element tag across manifests: ${tagName}`);
				}

				const componentName = `${source.componentPrefix ?? ''}${getComponentName(tagName, declaration.name)}`;
				if (!componentIdentifier.test(componentName)) {
					throw new Error(
						`Invalid generated Svelte component name: ${componentName}. Check the manifest name and componentPrefix.`
					);
				}
				if (componentNames.has(componentName)) {
					throw new Error(`Duplicate generated Svelte component name: ${componentName}`);
				}

				tags.add(tagName);
				componentNames.add(componentName);
				components.push({
					tagName,
					componentName,
					fileName: `${componentName}.svelte`,
					properties: getPropertyNames(declaration.members ?? [])
				});
			}
		}
	}

	if (components.length === 0) {
		throw new Error(
			'No custom-element declarations found in the configured Custom Elements Manifests.'
		);
	}
	components.sort((left, right) => left.componentName.localeCompare(right.componentName));

	await mkdir(directory, { recursive: true });
	const adapterImport = relativeModuleSpecifier(
		directory,
		resolve(pluginDirectory, '../sveltekit/LitElement.svelte')
	);
	const typesImport = relativeModuleSpecifier(
		directory,
		resolve(pluginDirectory, '../sveltekit/types.js')
	);
	await Promise.all(
		components.map(({ tagName, fileName, properties }) =>
			writeIfChanged(
				resolve(directory, fileName),
				componentSource(tagName, properties, adapterImport, typesImport)
			)
		)
	);
	await writeIfChanged(
		resolve(directory, 'components.d.ts'),
		declarationsSource(virtualModuleName, typesImport, components)
	);

	return components;
}
