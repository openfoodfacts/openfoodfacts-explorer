import { persisted } from 'svelte-local-storage-store';
import { DEFAULT_BULK_FIELD, isBulkField, type BulkField } from '#lib/bulkActions.js';

/**
 * What the moderator last chose in the bulk edit dialog, kept between visits like the
 * OFFMassUpdate extension does: the field, the values to add, and the Folksonomy property.
 */
export type BulkEditDraft = {
	field: BulkField;
	entries: string[];
	folksonomyKey: string;
	folksonomyValue: string;
};

export const EMPTY_BULK_EDIT_DRAFT: BulkEditDraft = {
	field: DEFAULT_BULK_FIELD,
	entries: [],
	folksonomyKey: '',
	folksonomyValue: ''
};

/** Turn whatever was stored (maybe by an older version, maybe edited by hand) into a valid draft. */
export function normalizeBulkEditDraft(value: unknown): BulkEditDraft {
	const stored = (value ?? {}) as Partial<Record<keyof BulkEditDraft, unknown>>;
	return {
		field: isBulkField(stored.field) ? stored.field : DEFAULT_BULK_FIELD,
		entries: Array.isArray(stored.entries)
			? stored.entries.filter((entry): entry is string => typeof entry === 'string')
			: [],
		folksonomyKey: typeof stored.folksonomyKey === 'string' ? stored.folksonomyKey : '',
		folksonomyValue: typeof stored.folksonomyValue === 'string' ? stored.folksonomyValue : ''
	};
}

export const bulkEditDraft = persisted<BulkEditDraft>('bulkEditDraft', EMPTY_BULK_EDIT_DRAFT);
