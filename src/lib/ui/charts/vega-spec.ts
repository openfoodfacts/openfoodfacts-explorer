import type { Spec, Mark } from 'vega';

/**
 * Applies a resolved theme color to the fill and stroke of top-level marks.
 * Vega cannot use CSS variables directly, so the color must be resolved
 * beforehand.
 *
 * @param marks - Marks from a compiled Vega spec.
 * @param primaryColor - Resolved primary theme color.
 * @returns New marks with updated enter and update encodings.
 */
export function patchMarksForDarkMode(marks: Mark[], primaryColor: string): Mark[] {
	// A mark's `encode` sets its visual properties: `enter` runs once when an
	// item is created, `update` right after it and on every re-render (hover
	// included), so the color in `update` is the one that stays.
	const applyColorToMark = (mark: Mark): Mark =>
		({
			...mark,
			encode: {
				...mark.encode,
				update: {
					...mark.encode?.update,
					fill: { value: primaryColor },
					stroke: { value: primaryColor }
				},
				enter: { ...mark.encode?.enter, fill: { value: primaryColor } }
			}
		}) as Mark;

	return marks.map(applyColorToMark);
}

/**
 * Adapts a Vega spec to make band axis labels more readable.
 *
 * Removes two-letter language prefixes, wraps long labels at hyphens, and adds
 * a `labelsSideways` signal for rotating labels. Axes with existing label
 * encodings are left unchanged. The spec also gains band padding and
 * width-fitting autosize.
 *
 * @param spec - Vega spec to adapt.
 * @param bandScales - Names of scales whose axes should receive label encodings.
 * @param options - Band padding and estimated character width in pixels.
 * @returns A new spec with readable band labels.
 */
export function withReadableBandLabels(
	spec: Spec,
	bandScales: Set<string | undefined>,
	options: { bandPadding: number; charWidth: number } = { bandPadding: 0.2, charWidth: 6 }
): Spec {
	// The strings below are Vega expressions: Vega evaluates them per axis label
	// at render time, with `datum.label` holding the label text.
	// "en:organic" -> "organic"
	const labelWithoutLanguagePrefix = "replace(datum.label, regexp('^[a-z]{2}:'), '')";

	return {
		...spec,
		// fit-x: the given width is the whole chart's width, axes included; the plot shrinks to fit.
		// resize: grow the height when the labels turn sideways after the first render.
		autosize: { type: 'fit-x', contains: 'padding', resize: true },
		// A signal is a variable that expressions can read. VegaChart measures the
		// labels after rendering and sets this to true when neighbours would overlap.
		signals: [...(spec.signals ?? []), { name: 'labelsSideways', value: false }],
		// A band scale gives each category an equal slot; padding is the share of
		// the slot left empty around its bar.
		scales: spec.scales?.map((s) =>
			s.type === 'band' ? { ...s, padding: options.bandPadding } : s
		),
		axes: spec.axes?.map((axis) => {
			// Only category axes, and only when the spec has no label styling of its own.
			if (!bandScales.has(axis.scale) || axis.encode?.labels) return axis;
			// bandwidth() is the bar width; dividing out the padding gives the full slot width.
			const step = `bandwidth('${axis.scale}') / ${1 - options.bandPadding}`;
			// Estimated label width (characters x charWidth) fits in the slot with a 4px margin.
			const labelFits = `length(${labelWithoutLanguagePrefix}) * ${options.charWidth} <= ${step} - 4`;
			// An array of strings is drawn as one line per item: "en:sugar-free" -> ["sugar", "free"].
			const wrappedLabel = `split(${labelWithoutLanguagePrefix}, '-')`;
			return {
				...axis,
				encode: {
					...axis.encode,
					// Sideways: the full label, rotated and hanging below its tick.
					// Otherwise: horizontal and centred, wrapped at hyphens when too long.
					labels: {
						update: {
							text: {
								signal: `labelsSideways || ${labelFits} ? ${labelWithoutLanguagePrefix} : ${wrappedLabel}`
							},
							angle: { signal: `labelsSideways ? -90 : 0` },
							align: { signal: `labelsSideways ? 'right' : 'center'` },
							baseline: { signal: `labelsSideways ? 'middle' : 'top'` }
						}
					}
				}
			};
		})
	};
}
