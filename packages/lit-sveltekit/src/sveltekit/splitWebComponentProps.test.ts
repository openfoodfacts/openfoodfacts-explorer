import { describe, expect, it, vi } from 'vitest';
import { splitWebComponentProps } from './splitWebComponentProps.js';

const declared = ['product', 'showMatchTag', 'title', '__proto__', 'constructor', 'prototype'];

describe('splitWebComponentProps', () => {
	it('only passes declared properties while preserving host attributes and events', () => {
		const product = { product_name: 'Example' };
		const onclick = vi.fn();
		expect(
			splitWebComponentProps(declared, {
				product,
				showMatchTag: false,
				title: 'Component title',
				class: 'card',
				'aria-label': 'Product',
				'data-id': '123',
				onclick,
				innerHTML: '<script>unsafe</script>',
				connectedCallback: vi.fn(),
				unknown: 'ignored'
			})
		).toEqual({
			properties: { product, showMatchTag: false, title: 'Component title' },
			attributes: { class: 'card', 'aria-label': 'Product', 'data-id': '123', onclick }
		});
	});

	it('rejects prototype-related names even when declared by the component', () => {
		const props = JSON.parse(
			'{"__proto__":{"polluted":true},"constructor":"unsafe","prototype":"unsafe"}'
		);
		expect(splitWebComponentProps(declared, props)).toEqual({ properties: {}, attributes: {} });
	});
});
