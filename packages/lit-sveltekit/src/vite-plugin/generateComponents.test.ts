import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateLitSvelteComponents, outputDirectory } from './generateComponents.js';

let root: string;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'lit-wrappers-'));
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

async function writeManifest(fileName: string, tagName: string, name: string) {
	const declarations = [{ customElement: true, tagName, name }];
	await writeFile(join(root, fileName), JSON.stringify({ modules: [{ declarations }] }));
}

describe('generateLitSvelteComponents', () => {
	it('tells apart same-named components of two manifests with a prefix', async () => {
		await writeManifest('a.json', 'a-card', 'Card');
		await writeManifest('b.json', 'b-card', 'Card');

		const components = await generateLitSvelteComponents(root, [
			{ manifestPath: 'a.json' },
			{ manifestPath: 'b.json', componentPrefix: 'Other' }
		]);

		expect(components.map(({ componentName }) => componentName)).toEqual(['Card', 'OtherCard']);
	});

	it('gives each wrapper the fields a consumer can assign to', async () => {
		const field = (name: string, extra = {}) => ({ kind: 'field', name, ...extra });
		const members = [
			field('product'),
			field('variant', { privacy: 'public' }),
			field('loading', { privacy: 'private' }),
			field('cache', { privacy: 'protected' }),
			field('styles', { static: true }),
			field('link', { readonly: true }),
			{ kind: 'method', name: 'render' }
		];
		const declarations = [{ customElement: true, tagName: 'a-card', name: 'ACard', members }];
		await writeFile(join(root, 'a.json'), JSON.stringify({ modules: [{ declarations }] }));

		await generateLitSvelteComponents(root, [{ manifestPath: 'a.json' }]);

		const wrapper = await readFile(join(root, outputDirectory, 'ACard.svelte'), 'utf8');
		expect(wrapper).toContain('litProperties={["product","variant"]}');
	});

	it('rejects a tag that two manifests declare', async () => {
		await writeManifest('a.json', 'a-card', 'Card');
		await writeManifest('b.json', 'a-card', 'Other');

		await expect(
			generateLitSvelteComponents(root, [{ manifestPath: 'a.json' }, { manifestPath: 'b.json' }])
		).rejects.toThrow('a-card');
	});
});
