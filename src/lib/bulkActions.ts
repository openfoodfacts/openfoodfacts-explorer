import type { UserPermissionsContext } from '#lib/stores/user.js';

/**
 * Whether the bulk selection and bulk edit tools should be shown.
 *
 * Bulk edits can damage many products at once, so the tools are for moderators only,
 * and even moderators must turn them on in the settings (#1978).
 * The opt-in is separate from `hideModeratorTools`: other moderator tools are shown by default.
 */
export function canUseBulkActions(
	permissions: Pick<UserPermissionsContext, 'isModerator'>,
	prefs: { bulkActions?: boolean }
): boolean {
	return permissions.isModerator && prefs.bulkActions === true;
}

/** One barcode per line, the format the extension's "Copy" button writes to the clipboard. */
export function formatBarcodesForCopy(codes: readonly string[]): string {
	return codes.join('\n');
}
