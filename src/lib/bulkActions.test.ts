import { describe, expect, it, vi } from 'vitest';
import {
	BULK_FIELDS,
	BULK_REQUEST_DELAY_MS,
	canUseBulkActions,
	formatBarcodesForCopy,
	isBulkField,
	parseTagEntries,
	runSequentially
} from './bulkActions';

describe('canUseBulkActions', () => {
	it('needs both the moderator role and the opt-in setting', () => {
		expect(canUseBulkActions({ isModerator: true }, { bulkActions: true })).toBe(true);
		expect(canUseBulkActions({ isModerator: true }, { bulkActions: false })).toBe(false);
		expect(canUseBulkActions({ isModerator: false }, { bulkActions: true })).toBe(false);
		expect(canUseBulkActions({ isModerator: false }, { bulkActions: false })).toBe(false);
	});

	it('is off when the setting is missing', () => {
		expect(canUseBulkActions({ isModerator: true }, {})).toBe(false);
	});
});

describe('parseTagEntries', () => {
	it('splits on commas and new lines and trims entries', () => {
		expect(parseTagEntries(' en:green-teas ,Herbal  teas\nfr:Thés verts ')).toEqual([
			'en:green-teas',
			'Herbal teas',
			'fr:Thés verts'
		]);
	});

	it('drops blank and repeated entries, ignoring case', () => {
		expect(parseTagEntries('en:teas,, ,\nEN:Teas,en:teas')).toEqual(['en:teas']);
	});

	it('returns nothing for blank input', () => {
		expect(parseTagEntries('  \n , ')).toEqual([]);
	});
});

describe('runSequentially', () => {
	it('runs one item at a time and waits between items', async () => {
		const events: string[] = [];
		const sleep = vi.fn(async (ms: number) => {
			events.push(`sleep ${ms}`);
		});
		const task = vi.fn(async (code: string) => {
			events.push(`start ${code}`);
			await Promise.resolve();
			events.push(`end ${code}`);
			return {};
		});

		const results = await runSequentially(['1', '2', '3'], task, { sleep });

		expect(events).toEqual([
			'start 1',
			'end 1',
			`sleep ${BULK_REQUEST_DELAY_MS}`,
			'start 2',
			'end 2',
			`sleep ${BULK_REQUEST_DELAY_MS}`,
			'start 3',
			'end 3'
		]);
		expect(results).toEqual([
			{ code: '1', ok: true },
			{ code: '2', ok: true },
			{ code: '3', ok: true }
		]);
	});

	it('records failures and thrown errors and goes on with the next items', async () => {
		const task = async (code: string) => {
			if (code === '2') return { error: 'rejected' };
			if (code === '3') throw new Error('network down');
			return {};
		};

		const results = await runSequentially(['1', '2', '3', '4'], task, { sleep: async () => {} });

		expect(results).toEqual([
			{ code: '1', ok: true },
			{ code: '2', ok: false, error: 'rejected' },
			{ code: '3', ok: false, error: 'network down' },
			{ code: '4', ok: true }
		]);
	});

	it('reports progress after each item', async () => {
		const onProgress = vi.fn();

		await runSequentially(['1', '2'], async () => ({}), { sleep: async () => {}, onProgress });

		expect(onProgress).toHaveBeenCalledTimes(2);
		expect(onProgress).toHaveBeenLastCalledWith([
			{ code: '1', ok: true },
			{ code: '2', ok: true }
		]);
	});

	it('stops before the next item once aborted', async () => {
		const controller = new AbortController();
		const task = vi.fn(async (code: string) => {
			if (code === '2') controller.abort();
			return {};
		});

		const results = await runSequentially(['1', '2', '3'], task, {
			sleep: async () => {},
			signal: controller.signal
		});

		expect(task).toHaveBeenCalledTimes(2);
		expect(results.map((result) => result.code)).toEqual(['1', '2']);
	});
});

describe('bulk fields', () => {
	it('offers every additive field of the extension, and none that replaces a value', () => {
		expect(BULK_FIELDS).toEqual([
			'packaging',
			'brands',
			'categories',
			'labels',
			'origins',
			'manufacturing_places',
			'purchase_places',
			'stores',
			'countries',
			'folksonomy'
		]);
		expect(BULK_FIELDS).not.toContain('quantity');
		expect(BULK_FIELDS).not.toContain('product_type');
	});

	it('recognizes only known fields', () => {
		expect(isBulkField('labels')).toBe(true);
		expect(isBulkField('folksonomy')).toBe(true);
		expect(isBulkField('quantity')).toBe(false);
		expect(isBulkField(undefined)).toBe(false);
	});
});

describe('formatBarcodesForCopy', () => {
	it('writes one barcode per line', () => {
		expect(formatBarcodesForCopy(['1', '2', '3'])).toBe('1\n2\n3');
		expect(formatBarcodesForCopy([])).toBe('');
	});
});
