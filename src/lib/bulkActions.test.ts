import { describe, expect, it } from 'vitest';
import { canUseBulkActions, formatBarcodesForCopy } from './bulkActions';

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

describe('formatBarcodesForCopy', () => {
	it('writes one barcode per line', () => {
		expect(formatBarcodesForCopy(['1', '2', '3'])).toBe('1\n2\n3');
		expect(formatBarcodesForCopy([])).toBe('');
	});
});
