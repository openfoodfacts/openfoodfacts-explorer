/**
 * CSV helpers for client-side downloads, backed by csv-stringify.
 * The package import map selects the browser ESM build in the client and the Node build elsewhere.
 */

type Stringify = typeof import('csv-stringify/sync').stringify;

let stringifyPromise: Promise<Stringify> | undefined;

function loadStringify(): Promise<Stringify> {
	return (stringifyPromise ??= import('#csv-stringify-sync').then(({ stringify }) => stringify));
}

export async function toCsv(headers: string[], rows: unknown[][]): Promise<string> {
	const stringify = await loadStringify();

	return stringify([headers, ...rows], {
		escape_formulas: true,
		record_delimiter: '\r\n',
		// With CRLF record delimiters, lone \n/\r in cells still need quoting.
		quoted_match: /\r|\n/
	});
}

export function downloadCsv(filename: string, csv: string): void {
	// Without a byte order mark, Excel can misread UTF-8 and garble accented letters.
	const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement('a');
	anchor.href = url;
	anchor.download = filename;
	anchor.rel = 'noopener';
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}
