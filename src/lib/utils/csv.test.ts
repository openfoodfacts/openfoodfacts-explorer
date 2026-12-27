import { afterEach, describe, expect, it, vi } from 'vitest';

import { downloadCsv, toCsv } from './csv';
import { productToCsvRow, productsToCsv, SEARCH_CSV_HEADERS } from './searchCsvExport';

const resolveProductUrl = (barcode: string) => `/world-en/products/${barcode}`;

describe('toCsv', () => {
	it('builds a CRLF CSV with a trailing newline', async () => {
		expect(await toCsv(['a', 'b'], [['1', '2']])).toBe('a,b\r\n1,2\r\n');
	});

	it('quotes values containing commas, quotes, or newlines', async () => {
		expect(await toCsv(['h'], [['a,b']])).toBe('h\r\n"a,b"\r\n');
		expect(await toCsv(['h'], [['say "hi"']])).toBe('h\r\n"say ""hi"""\r\n');
		expect(await toCsv(['h'], [['line1\nline2']])).toBe('h\r\n"line1\nline2"\r\n');
	});

	it('escapes formula-like values to prevent CSV injection', async () => {
		expect(await toCsv(['h'], [['=1+1']])).toBe("h\r\n'=1+1\r\n");
		expect(await toCsv(['h'], [['+cmd']])).toBe("h\r\n'+cmd\r\n");
		expect(await toCsv(['h'], [['-2+2']])).toBe("h\r\n'-2+2\r\n");
		expect(await toCsv(['h'], [['@SUM(A1)']])).toBe("h\r\n'@SUM(A1)\r\n");
		expect(await toCsv(['h'], [[null, undefined]])).toBe('h\r\n,\r\n');
	});
});

describe('downloadCsv', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('starts the file with a UTF-8 byte order mark so Excel reads accents correctly', async () => {
		const anchor = { click: vi.fn(), remove: vi.fn() };
		vi.stubGlobal('document', {
			createElement: () => anchor,
			body: { appendChild: vi.fn() }
		});
		const createObjectURL = vi.spyOn(URL, 'createObjectURL');

		downloadCsv('products.csv', 'name\r\nCafé\r\n');

		const blob = createObjectURL.mock.calls[0][0] as Blob;
		// Compare bytes, because Blob.text() drops the byte order mark.
		expect(new Uint8Array(await blob.arrayBuffer())).toEqual(
			new TextEncoder().encode('\uFEFFname\r\nCafé\r\n')
		);
		expect(anchor.click).toHaveBeenCalledOnce();
	});
});

describe('productToCsvRow', () => {
	it('maps product fields and nutriments to the default columns', async () => {
		const row = productToCsvRow(
			{
				code: '3017620422003',
				product_name: 'Nutella',
				brands: 'Ferrero',
				quantity: '400 g',
				categories: 'Spreads, Hazelnut spreads',
				countries: 'France, Germany',
				nutriscore_grade: 'e',
				environmental_score_grade: 'd',
				nova_group: 4,
				nutriments: {
					'energy-kcal_100g': 539,
					fat_100g: 30.9,
					'saturated-fat_100g': 10.6,
					carbohydrates_100g: 57.5,
					sugars_100g: 56.3,
					fiber_100g: 0,
					proteins_100g: 6.3,
					salt_100g: 0.107
				}
			},
			resolveProductUrl
		);

		expect(row).toEqual([
			'3017620422003',
			'Nutella',
			'Ferrero',
			'400 g',
			'Spreads, Hazelnut spreads',
			'France, Germany',
			'/world-en/products/3017620422003',
			'e',
			'd',
			4,
			539,
			30.9,
			10.6,
			57.5,
			56.3,
			0,
			6.3,
			0.107
		]);
		expect(SEARCH_CSV_HEADERS).toHaveLength(row.length);
		expect(
			await productsToCsv(
				[
					{
						code: '1',
						product_name: 'A, B',
						brands: 'Brand',
						nutriments: {}
					}
				],
				resolveProductUrl
			)
		).toContain('"A, B"');
	});
});
