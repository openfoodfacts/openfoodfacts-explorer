import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateLitSvelteComponents } from './generateComponents.js';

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

	it('rejects a tag that two manifests declare', async () => {
		await writeManifest('a.json', 'a-card', 'Card');
		await writeManifest('b.json', 'a-card', 'Other');

		await expect(
			generateLitSvelteComponents(root, [{ manifestPath: 'a.json' }, { manifestPath: 'b.json' }])
		).rejects.toThrow('a-card');
	});
});
