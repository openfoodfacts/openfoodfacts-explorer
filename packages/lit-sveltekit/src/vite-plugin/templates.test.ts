import { describe, expect, it } from 'vitest';
import { compile } from 'svelte/compiler';
import { componentSource, declarationsSource } from './templates.js';

describe('generated templates', () => {
	it('escapes paths in Svelte script imports', () => {
		const source = componentSource('product-card', [], `./it's</script>.svelte`, './types.js');
		expect(source).toContain(`"./it's\\u003c/script>.svelte"`);
		expect(source.match(/<\/script>/g)).toHaveLength(1);
		expect(() => compile(source, { filename: 'ProductCard.svelte' })).not.toThrow();
	});

	it('escapes declaration imports', () => {
		const source = declarationsSource('virtual:components', './a"b.js', [
			{ tagName: 'z-card', componentName: 'ZCard' },
			{ tagName: 'a-card', componentName: 'ACard' }
		]);
		expect(source).toContain('"./a\\"b.js"');
	});
});
