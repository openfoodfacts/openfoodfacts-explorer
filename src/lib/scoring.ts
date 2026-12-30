import { getPreference, type UserPreference } from '#lib/stores/preferencesStore.js';
import type {
	ProductAttributeForScoring,
	ProductAttributeForScoringGroup
} from '#lib/api/product.js';

export type MatchStatus =
	| 'unknown_match'
	| 'does_not_match'
	| 'may_not_match'
	| 'very_good_match'
	| 'good_match'
	| 'poor_match';

export type ScoreData = {
	score: number;
	matchStatus: MatchStatus;
	totalWeights: number;
	totalWeightedScore: number;
};

// Preference importance weights
const PREF_WEIGHTS = {
	mandatory: 2,
	very_important: 2,
	important: 1,
	not_important: 0
} as const;

const MISMATCH_MAX_MATCH = 10;

export type PreferenceVerdict = 'no_match' | 'may_not_match' | 'unknown' | 'match';

export function verdictOf(
	attribute: { status?: string; match?: number },
	mandatory: boolean
): PreferenceVerdict {
	if (attribute.status === 'unknown') return 'unknown';
	const match = attribute.match ?? 0;
	// The server sends exactly 50 for "maybe", e.g. maybe vegan.
	if (match === 50) return 'may_not_match';
	if (!mandatory) return match < 50 ? 'no_match' : 'match';
	if (match <= MISMATCH_MAX_MATCH) return 'no_match';
	return match < 50 ? 'may_not_match' : 'match';
}

// Get weight for preference importance
const getWeight = (importance: string): number =>
	PREF_WEIGHTS[importance as keyof typeof PREF_WEIGHTS] ?? 0;

// source of algorithm: https://github.com/openfoodfacts/openfoodfacts-server/blob/main/html/js/product-search.js
export function calculateScore(
	productAttributes: ProductAttributeForScoringGroup[],
	currentPrefs: UserPreference[]
): ScoreData {
	let totalWeightedScore = 0;
	let totalWeights = 0;
	let hasMandatoryMismatch = false;
	let hasMandatoryUncertain = false;
	let hasMandatoryUnknown = false;
	let unknownWeightSum = 0;

	for (const group of productAttributes) {
		for (const attr of group.attributes) {
			const pref = getPreference(currentPrefs, group.id, attr.id);
			if (!pref) {
				continue; // No preference set for this attribute
			} else if (pref.type !== 'attribute') {
				continue; // Skip non-attribute preferences
			}

			const prefValue = pref.value;
			const weight = getWeight(prefValue);
			if (weight === 0) continue;

			totalWeights += weight;

			const mandatory = prefValue === 'mandatory';
			const verdict = verdictOf(attr, mandatory);

			// An unknown attribute adds its weight but no match, so it can't count as a mismatch.
			if (verdict === 'unknown') {
				unknownWeightSum += weight;
				if (mandatory) hasMandatoryUnknown = true;
				continue;
			}

			totalWeightedScore += (attr.match ?? 0) * weight;

			if (mandatory) {
				if (verdict === 'no_match') {
					hasMandatoryMismatch = true;
				} else if (verdict === 'may_not_match') {
					hasMandatoryUncertain = true;
				}
			}
		}
	}

	// Normalize score to 0-100. Thresholds apply to the unrounded value, as on the server.
	const normalizedScore = totalWeights > 0 ? totalWeightedScore / totalWeights : 0;

	let matchStatus: MatchStatus;

	if (hasMandatoryMismatch) {
		matchStatus = 'does_not_match';
	} else if (hasMandatoryUncertain) {
		matchStatus = 'may_not_match';
	} else if (hasMandatoryUnknown || unknownWeightSum >= totalWeights / 2) {
		// Also true when nothing is weighted (0 >= 0) or the product has no attributes.
		matchStatus = 'unknown_match';
	} else if (normalizedScore >= 75) {
		matchStatus = 'very_good_match';
	} else if (normalizedScore >= 50) {
		matchStatus = 'good_match';
	} else {
		matchStatus = 'poor_match';
	}

	return {
		// A failed mandatory preference overrides the weighted average
		score: hasMandatoryMismatch ? 0 : Math.round(normalizedScore),
		matchStatus,
		totalWeights,
		totalWeightedScore
	};
}

export function getMismatchedAttributes(
	productAttributes: ProductAttributeForScoringGroup[],
	currentPrefs: UserPreference[]
): ProductAttributeForScoring[] {
	return productAttributes.flatMap((group) =>
		group.attributes.filter((attr) => {
			const pref = getPreference(currentPrefs, group.id, attr.id);
			return (
				pref?.type === 'attribute' &&
				getWeight(pref.value) > 0 &&
				attr.status === 'known' &&
				(attr.match ?? 0) <= MISMATCH_MAX_MATCH
			);
		})
	);
}
