import { verdictOf, type PreferenceVerdict } from '#lib/scoring.js';
import { getPreference, type UserPreference } from '#lib/stores/preferencesStore.js';

type Attribute = { id?: string; status?: string; match?: number };

export type PreferenceRow<T> = { attribute: T; value: string; verdict: PreferenceVerdict };

const VERDICT_ORDER: PreferenceVerdict[] = ['no_match', 'may_not_match', 'unknown', 'match'];

export const byVerdict = (a: PreferenceRow<unknown>, b: PreferenceRow<unknown>) =>
	VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict);

/** The product's attributes that count towards the score, in product order. */
export function getPreferenceRows<T extends Attribute>(
	groups: { id: string; attributes: T[] }[],
	preferences: UserPreference[]
): PreferenceRow<T>[] {
	return groups.flatMap((group) =>
		group.attributes.flatMap((attribute) => {
			if (!attribute.id) return [];
			const preference = getPreference(preferences, group.id, attribute.id);
			if (preference?.type !== 'attribute' || preference.value === 'not_important') return [];
			const { value } = preference;
			return [{ attribute, value, verdict: verdictOf(attribute, value === 'mandatory') }];
		})
	);
}
