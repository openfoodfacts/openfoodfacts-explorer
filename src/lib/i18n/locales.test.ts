import { expect, it } from 'vitest';

it('loads sorted locales in browsers without Array.prototype.toSorted', async () => {
	const original = Object.getOwnPropertyDescriptor(Array.prototype, 'toSorted');
	try {
		Reflect.deleteProperty(Array.prototype, 'toSorted');
		const { availableLocales } = await import('./locales.js');
		expect(availableLocales).toContain('en-US');
		expect(availableLocales).toEqual([...availableLocales].sort());
	} finally {
		if (original) Object.defineProperty(Array.prototype, 'toSorted', original);
	}
});
