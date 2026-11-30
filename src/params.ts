import { defineParams } from '@sveltejs/kit/params';

const matchBarcode = (param: string) => {
	return /^(?:\d{5,8}|\d{12,14})$/.test(param);
};

/** Whether every part of a facet path has some text, so "brands//labels" is not allowed. */
function hasNoEmptyPart(parts: string[]): boolean {
	for (const part of parts) {
		if (part === '') {
			return false;
		}
	}
	return true;
}

/**
 * Whether a facet path lists the values of a facet, such as "brands"
 * or "brands/ferrero/categories". These paths have an odd number of parts.
 */
export function isFacetListPath(param: string): boolean {
	const parts = param.split('/');
	const isOdd = parts.length % 2 === 1;
	return isOdd && hasNoEmptyPart(parts);
}

/**
 * Whether a facet path shows the products of some values, such as "brands/ferrero"
 * or "brands/ferrero/categories/en:spreads". These paths have an even number of parts.
 */
export function isFacetValuePath(param: string): boolean {
	const parts = param.split('/');
	const isEven = parts.length % 2 === 0;
	return isEven && hasNoEmptyPart(parts);
}

export const params = defineParams({
	barcode: (param) => (matchBarcode(param) ? param : undefined),
	facetList: (param) => (isFacetListPath(param) ? param : undefined),
	facetValue: (param) => (isFacetValuePath(param) ? param : undefined)
});
