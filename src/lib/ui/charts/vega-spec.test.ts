import { describe, it, expect } from 'vitest';
import { parse, View, type Spec } from 'vega';
import { patchMarksForDarkMode, withReadableBandLabels } from './vega-spec';

const barChart = (categories: string[], width: number): Spec => ({
	width,
	height: 100,
	data: [{ name: 'table', values: categories.map((category) => ({ category, count: 1 })) }],
	scales: [
		{ name: 'x', type: 'band', domain: { data: 'table', field: 'category' }, range: 'width' },
		{ name: 'y', domain: { data: 'table', field: 'count' }, range: 'height' }
	],
	axes: [{ orient: 'bottom', scale: 'x' }],
	marks: [
		{
			type: 'rect',
			from: { data: 'table' },
			encode: {
				update: {
					x: { scale: 'x', field: 'category' },
					width: { scale: 'x', band: 1 },
					y: { scale: 'y', field: 'count' },
					y2: { scale: 'y', value: 0 },
					fill: { value: 'steelblue' }
				}
			}
		}
	]
});

async function draw(spec: Spec, signals: Record<string, unknown> = {}) {
	const view = new View(parse(spec), { renderer: 'none' });
	for (const [name, value] of Object.entries(signals)) view.signal(name, value);
	await view.runAsync();
	const svg = await view.toSVG();
	view.finalize();
	return svg;
}

/** The category labels as drawn, one entry per label, with wrapped lines joined by "|". */
function categoryLabels(svg: string) {
	const axis = /role-axis-label[^>]*>(.*?)<\/g>/s.exec(svg)?.[1] ?? '';
	return [...axis.matchAll(/<text([^>]*)>(.*?)<\/text>/gs)].map(([, attributes, content]) => ({
		text: content
			.split(/<[^>]+>/)
			.filter(Boolean)
			.join('|'),
		rotated: attributes.includes('rotate(-90)')
	}));
}

const readable = (categories: string[], width: number) =>
	withReadableBandLabels(barChart(categories, width), new Set(['x']));

describe('withReadableBandLabels', () => {
	it('drops the language prefix', async () => {
		const svg = await draw(readable(['en:milk', 'fr:lait'], 400));

		expect(categoryLabels(svg).map((label) => label.text)).toEqual(['milk', 'lait']);
	});

	it('wraps at hyphens only the labels that do not fit under their bar', async () => {
		const svg = await draw(readable(['en:no-gluten', 'en:no-added-sugar'], 150));

		expect(categoryLabels(svg).map((label) => label.text)).toEqual(['no-gluten', 'no|added|sugar']);
	});

	it('draws full labels vertically once they are turned sideways', async () => {
		const svg = await draw(readable(['en:no-added-sugar'], 40), { labelsSideways: true });

		expect(categoryLabels(svg)).toEqual([{ text: 'no-added-sugar', rotated: true }]);
	});
});

describe('patchMarksForDarkMode', () => {
	it('draws the bars in the theme colour instead of the one in the spec', async () => {
		const spec = barChart(['milk'], 100);

		const svg = await draw({ ...spec, marks: patchMarksForDarkMode(spec.marks!, '#ff0000') });

		expect(svg).toContain('fill="#ff0000"');
		expect(svg).not.toContain('steelblue');
	});
});
