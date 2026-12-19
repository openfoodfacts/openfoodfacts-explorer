/**
 * Read the product code and revision from a Product Opener revision link,
 * like https://world.openfoodfacts.org/product/3017620422003/nutella?rev=12
 * The word "product" is translated in other languages (e.g. /produit/ in French),
 * so only the barcode after it is checked.
 */
export function getRevisionFromUrl(url: string): { code: string; rev: string } | null {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}

	const parts = parsed.pathname.split('/');
	const code = parts[2];
	const rev = parsed.searchParams.get('rev');

	if (code == null || !/^\d+$/.test(code)) {
		return null;
	}
	if (rev == null || rev === '') {
		return null;
	}
	return { code: code, rev: rev };
}
