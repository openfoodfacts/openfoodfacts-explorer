import { MISMATCH_MAX_MATCH } from '#lib/scoring.js';
import { getPreference, type UserPreference } from '#lib/stores/preferencesStore.js';

type Attribute = { id?: string; status?: string; match?: number };

export type PreferenceVerdict = 'no_match' | 'may_not_match' | 'unknown' | 'match';
export type PreferenceRow<T> = { attribute: T; verdict: PreferenceVerdict };

const VERDICT_ORDER: PreferenceVerdict[] = ['no_match', 'may_not_match', 'unknown', 'match'];

function verdictOf(attribute: Attribute, mandatory: boolean): PreferenceVerdict {
	if (attribute.status === 'unknown') return 'unknown';
	const match = attribute.match ?? 0;
	if (!mandatory) return match < 50 ? 'no_match' : 'match';
	if (match <= MISMATCH_MAX_MATCH) return 'no_match';
	return match <= 50 ? 'may_not_match' : 'match';
}

/** Preferred attributes split into mandatory and other ones, each ordered failing, uncertain, unknown, then matching. */
export function getPreferenceRows<T extends Attribute>(
	groups: { id: string; attributes: T[] }[],
	preferences: UserPreference[]
): { mandatory: PreferenceRow<T>[]; other: PreferenceRow<T>[] } {
	const mandatory: PreferenceRow<T>[] = [];
	const other: PreferenceRow<T>[] = [];
	for (const group of groups) {
		for (const attribute of group.attributes) {
			if (!attribute.id) continue;
			const preference = getPreference(preferences, group.id, attribute.id);
			if (preference?.type !== 'attribute' || preference.value === 'not_important') continue;
			const isMandatory = preference.value === 'mandatory';
			(isMandatory ? mandatory : other).push({
				attribute,
				verdict: verdictOf(attribute, isMandatory)
			});
		}
	}
	const byVerdict = (a: PreferenceRow<T>, b: PreferenceRow<T>) =>
		VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict);
	return { mandatory: mandatory.toSorted(byVerdict), other: other.toSorted(byVerdict) };
}

/** Default preferences that count towards the score, named after the product's attributes. */
export function getScoringDefaults(
	groups: { id: string; attributes: { id?: string; name?: string; icon_url?: string }[] }[],
	defaults: UserPreference[]
): { name: string; value: string; icon?: string }[] {
	return defaults.flatMap((preference) => {
		if (preference.type !== 'attribute' || preference.value === 'not_important') return [];
		const attribute = groups
			.find((group) => group.id === preference.groupId)
			?.attributes.find((item) => item.id === preference.attributeId);
		return attribute?.name
			? [{ name: attribute.name, value: preference.value, icon: attribute.icon_url }]
			: [];
	});
}
