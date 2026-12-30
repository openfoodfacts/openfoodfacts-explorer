export type SortOrder = 'name' | 'count' | 'values';

interface SortableKey {
	k: string;
	count?: number | null;
	values?: number | null;
}

export function sortKeys<T extends SortableKey>(keys: readonly T[], order: SortOrder): T[] {
	return keys.toSorted((a, b) => {
		if (order !== 'name') {
			const difference = (b[order] ?? 0) - (a[order] ?? 0);
			if (difference !== 0) return difference;
		}
		return a.k.localeCompare(b.k);
	});
}
