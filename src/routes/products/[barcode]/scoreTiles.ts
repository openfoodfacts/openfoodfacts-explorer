import type { WebsiteFlavor } from '#lib/flavor.js';
import { getPreference, type UserPreference } from '#lib/stores/preferencesStore.js';

/** Attribute IDs to highlight for each Open Facts product flavor, in display order. */
export const SCORE_TILE_IDS: Record<WebsiteFlavor, readonly string[]> = {
	food: ['nutriscore', 'nova', 'ecoscore'],
	beauty: [],
	petfood: [],
	product: []
};

/** Keep the flavor's default tiles unless the visitor explicitly disables one. */
export function getScoreTiles<T extends { id?: string }>(
	groups: { id: string; attributes: T[] }[],
	tileIds: readonly string[],
	preferences: UserPreference[]
): T[] {
	return tileIds.flatMap((id) => {
		for (const group of groups) {
			const attribute = group.attributes.find((item) => item.id === id);
			if (!attribute) continue;
			const preference = getPreference(preferences, group.id, id);
			return preference?.type === 'attribute' && preference.value === 'not_important'
				? []
				: [attribute];
		}
		return [];
	});
}
