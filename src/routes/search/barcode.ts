import { Gs1Barcode } from '#lib/barcodes/gs1.js';

/**
 * Normalizes a 12-digit UPC-A search query to its 13-digit zero-prefixed EAN-13 form.
 */
export function normalizeBarcodeQuery(query: string): string | null {
	const trimmed = query.trim();
	if (!/^\d{12}$/.test(trimmed)) {
		return null;
	}

	const barcode = Gs1Barcode.parse(trimmed);
	return barcode?.isUPC() ? `0${trimmed}` : null;
}
