import type { Spec, View } from 'vega';
import { neighbourLabelWidth } from '#lib/ui/browser-utils.js';

const LABEL_FONT = '10px sans-serif';
const LABEL_GAP = 10;

type BandAxis = { scale: string; data: string; field: string };

/** "en:organic" -> "organic" */
export function withoutLanguagePrefix(label: string): string {
	return label.replace(/^[a-z]{2}:/, '');
}

/** Returns the first category axis whose labels come from a data field, if there is one. */
export function findBandAxis(spec: Spec): BandAxis | undefined {
	const bandScales = new Map(
		(spec.scales ?? []).filter((s) => s.type === 'band').map((s) => [s.name, s])
	);
	const scale = spec.axes?.find((axis) => bandScales.has(axis.scale))?.scale;
	if (!scale) return;

	const domain = (bandScales.get(scale) as { domain?: { data?: string; field?: string } }).domain;
	if (!domain?.data || !domain.field) return;

	return { scale, data: domain.data, field: domain.field };
}

/**
 * Turns the labels sideways when neighbours would overlap at the drawn bar width, and keeps doing
 * so when the chart is resized. Stops once `isStale` returns true.
 */
export async function keepLabelsReadable(view: View, axis: BandAxis, isStale: () => boolean) {
	const fit = async () => {
		if (isStale()) return;
		// Read from the view: the spec's rows include values its transforms filter out.
		const labels = view
			.data(axis.data)
			.map((row) => withoutLanguagePrefix(String(row[axis.field])));
		const step = (view.scale(axis.scale) as unknown as { step(): number }).step();
		const sideways = step < neighbourLabelWidth(labels, LABEL_FONT) + LABEL_GAP;
		await view.signal('labelsSideways', sideways).runAsync();
	};

	await fit();
	if (isStale()) return;

	let fittedWidth = view.width();
	view.addResizeListener((width) => {
		// A label flip fires this at the same width; skip it so one flip cannot cause another.
		if (width === fittedWidth) return;
		fittedWidth = width;
		fit();
	});
}
