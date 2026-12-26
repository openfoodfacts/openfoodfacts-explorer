import type { FacetResponse } from '@openfoodfacts/openfoodfacts-nodejs';

export type FacetTag = FacetResponse['tags'][number];
export type FacetSortColumn = 'name' | 'known' | 'products';
export type FacetSortDirection = 'asc' | 'desc';
export type FacetSort = {
	column: FacetSortColumn;
	direction: FacetSortDirection;
};

/** Default sort direction when a column is clicked for the first time. */
export function defaultSortDirection(column: FacetSortColumn): FacetSortDirection {
	return column === 'name' ? 'asc' : 'desc';
}

/** Toggle the active column's direction, or activate a new column with its default direction. */
export function nextFacetSort(current: FacetSort | null, column: FacetSortColumn): FacetSort {
	if (current?.column === column) {
		return {
			column,
			direction: current.direction === 'asc' ? 'desc' : 'asc'
		};
	}
	return {
		column,
		direction: defaultSortDirection(column)
	};
}

/** Sort the currently displayed page of facet tags without mutating the input array. */
export function sortFacetTags(
	tags: readonly FacetTag[],
	sort: FacetSort | null,
	locale?: string
): FacetTag[] {
	if (sort === null) {
		return [...tags];
	}

	const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
	const factor = sort.direction === 'asc' ? 1 : -1;

	return [...tags].sort((a, b) => {
		let primary: number;

		if (sort.column === 'name') {
			primary = collator.compare(a.name, b.name) * factor;
		} else if (sort.column === 'products') {
			primary = (a.products - b.products) * factor;
		} else {
			// Keep unavailable taxonomy values (-1) at the bottom regardless of sort direction.
			const aMissing = a.known === -1;
			const bMissing = b.known === -1;
			if (aMissing !== bMissing) {
				return aMissing ? 1 : -1;
			}
			primary = (a.known - b.known) * factor;
		}

		if (primary !== 0) {
			return primary;
		}

		const byName = collator.compare(a.name, b.name);
		if (byName !== 0) {
			return byName;
		}

		return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
	});
}
