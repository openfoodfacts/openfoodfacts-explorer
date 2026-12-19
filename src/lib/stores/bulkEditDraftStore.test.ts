import { describe, expect, it } from 'vitest';
import { EMPTY_BULK_EDIT_DRAFT, normalizeBulkEditDraft } from './bulkEditDraftStore';

describe('normalizeBulkEditDraft', () => {
	it('keeps a valid draft', () => {
		const draft = {
			field: 'labels',
			entries: ['en:organic'],
			folksonomyKey: 'vegan',
			folksonomyValue: 'yes'
		};

		expect(normalizeBulkEditDraft(draft)).toEqual(draft);
	});

	it('starts from an empty draft when nothing is stored', () => {
		expect(normalizeBulkEditDraft(undefined)).toEqual(EMPTY_BULK_EDIT_DRAFT);
		expect(normalizeBulkEditDraft(null)).toEqual(EMPTY_BULK_EDIT_DRAFT);
	});

	it('drops what is not valid, e.g. a field that replaces values', () => {
		expect(
			normalizeBulkEditDraft({ field: 'quantity', entries: ['ok', 3], folksonomyKey: 1 })
		).toEqual({ ...EMPTY_BULK_EDIT_DRAFT, entries: ['ok'] });
	});
});
