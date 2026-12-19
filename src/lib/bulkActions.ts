import type { UserPermissionsContext } from '#lib/stores/user.js';

/**
 * Pause between two bulk edit requests, in milliseconds.
 * Matches the OFFMassUpdate extension, which waits one second after each request.
 */
export const BULK_REQUEST_DELAY_MS = 1000;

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

/**
 * Split the text typed by a moderator into tag entries.
 * Entries are separated by commas or new lines; blanks and repeats are dropped.
 * @example parseTagEntries('en:teas, Green teas\nen:teas') // ['en:teas', 'Green teas']
 */
export function parseTagEntries(input: string): string[] {
	const seen = new Set<string>();
	const entries: string[] = [];
	for (const raw of input.split(/[,\n]/)) {
		const entry = raw.trim().replace(/\s+/g, ' ');
		const key = entry.toLowerCase();
		if (entry === '' || seen.has(key)) continue;
		seen.add(key);
		entries.push(entry);
	}
	return entries;
}

/**
 * Tag fields a moderator can add values to, in the order of the OFFMassUpdate extension's menu.
 * Each one only adds values: the existing ones are kept.
 * The extension's two fields that replace a value (quantity, product type) are left out on purpose.
 */
export const BULK_TAG_FIELDS = [
	'packaging',
	'brands',
	'categories',
	'labels',
	'origins',
	'manufacturing_places',
	'purchase_places',
	'stores',
	'countries'
] as const;

export type BulkTagField = (typeof BULK_TAG_FIELDS)[number];

/** Everything the bulk edit dialog can do: add values to a tag field, or add a Folksonomy property. */
export type BulkField = BulkTagField | 'folksonomy';

export const BULK_FIELDS: readonly BulkField[] = [...BULK_TAG_FIELDS, 'folksonomy'];

export const DEFAULT_BULK_FIELD: BulkField = 'categories';

export function isBulkField(value: unknown): value is BulkField {
	return typeof value === 'string' && (BULK_FIELDS as readonly string[]).includes(value);
}

/** One barcode per line, the format the extension's "Copy" button writes to the clipboard. */
export function formatBarcodesForCopy(codes: readonly string[]): string {
	return codes.join('\n');
}

export type BulkItemResult =
	{ code: string; ok: true } | { code: string; ok: false; error: string };

export type RunSequentiallyOptions = {
	/** Pause between two requests, in milliseconds. */
	delayMs?: number;
	/** Called after each item, with the results so far. */
	onProgress?: (results: BulkItemResult[]) => void;
	/** Stops before the next item when aborted. Items already sent are kept. */
	signal?: AbortSignal;
	/** Injected in tests to avoid real timers. */
	sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Run `task` for each code, one at a time, with a pause between requests.
 * A failing item is recorded and the run goes on with the next one.
 * @returns one result per item that was run, in order
 */
export async function runSequentially(
	codes: readonly string[],
	task: (code: string) => Promise<{ error?: string }>,
	{
		delayMs = BULK_REQUEST_DELAY_MS,
		onProgress,
		signal,
		sleep = defaultSleep
	}: RunSequentiallyOptions = {}
): Promise<BulkItemResult[]> {
	const results: BulkItemResult[] = [];

	for (const [index, code] of codes.entries()) {
		if (signal?.aborted) break;
		if (index > 0) {
			await sleep(delayMs);
			if (signal?.aborted) break;
		}

		let result: BulkItemResult;
		try {
			const { error } = await task(code);
			result = error == null ? { code, ok: true } : { code, ok: false, error };
		} catch (error) {
			result = { code, ok: false, error: error instanceof Error ? error.message : String(error) };
		}

		results.push(result);
		onProgress?.([...results]);
	}

	return results;
}
