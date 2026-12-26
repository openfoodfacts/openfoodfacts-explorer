import type { FormNutrient, HundredBasis } from '#lib/api.js';

/** The values declared per 100 g or 100 ml, by nutrient id */
type Nutrients = Record<string, FormNutrient>;

export type IssueSeverity = 'warning' | 'error';

export type Issue = {
	severity: IssueSeverity;
	field?: string; // e.g., 'energy', 'proteins', 'all', etc.
	title: string;
	desc?: string;
};

type ServingSizeValidationResult = 'valid' | 'missing-number' | 'missing-unit' | 'unknown-unit';

type AnalysisFunc = (nutrients: Nutrients) => Issue[];

// Match numeric tokens so we can inspect the surrounding text for units.
const NUMBER_PATTERN = /\.\d+|\d+(?:[,.]\d+)?/g;
// Match characters that are letters in any language.
const LETTER_PATTERN = /\p{L}/u;

function isLetter(character: string | undefined): boolean {
	return character != null && LETTER_PATTERN.test(character);
}

/**
 * Nutriment values are numbers, but the edit form stores an empty string while a field is being
 * cleared. Normalise both shapes so the checks below never do maths on strings.
 */
function nutrimentNumber(value: unknown): number | null {
	if (value == null || value === '') {
		return null;
	}

	const numeric = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
	return Number.isFinite(numeric) ? numeric : null;
}

const GRAMS_PER_UNIT: Record<string, number> = {
	g: 1,
	mg: 1e-3,
	µg: 1e-6,
	ug: 1e-6,
	mcg: 1e-6,
	μg: 1e-6
};

// Alcohol is usually declared in % vol, not in grams. 1 % vol is roughly
// 0.789 g of ethanol per 100 ml, which is close enough to per 100 g.
const GRAMS_PER_ALCOHOL_VOLUME_PERCENT = 0.789;
const ALCOHOL_VOLUME_UNITS = new Set(['%vol', 'vol%', '%']);

type GramAmount = { kind: 'grams'; grams: number } | { kind: 'missing' } | { kind: 'unknown-unit' };

/*
 * Converts nutrient values to grams before comparison.
 * Missing units are treated as grams, while unsupported units are skipped.
 */
function gramAmount(nutrients: Nutrients, field: string): GramAmount {
	const value = nutrimentNumber(nutrients[field]?.value_string);

	if (value == null) {
		return { kind: 'missing' };
	}

	const rawUnit = (nutrients[field]?.unit ?? '').trim().toLowerCase().replace('μ', 'µ');
	const factor = rawUnit === '' ? 1 : GRAMS_PER_UNIT[rawUnit];

	if (factor != null) {
		return { kind: 'grams', grams: value * factor };
	}

	// Beer and wine store alcohol as ABV, e.g. `alcohol: 5, alcohol_unit: '% vol'`.
	// Without this, those products would skip the energy and macro-sum checks.
	const compactUnit = rawUnit.replace(/\s+/g, '');
	if (field === 'alcohol' && ALCOHOL_VOLUME_UNITS.has(compactUnit)) {
		return { kind: 'grams', grams: value * GRAMS_PER_ALCOHOL_VOLUME_PERCENT };
	}

	return { kind: 'unknown-unit' };
}

/*
 * Gram amounts for a group of fields, or `null` when any of them uses a unit we cannot convert.
 * Missing values count as zero, which is how the aggregate checks have always treated them.
 */
function allGramAmounts(
	nutrients: Nutrients,
	fields: readonly string[]
): Record<string, number> | null {
	const amounts: Record<string, number> = {};

	for (const field of fields) {
		const amount = gramAmount(nutrients, field);

		if (amount.kind === 'unknown-unit') {
			return null;
		}

		amounts[field] = amount.kind === 'grams' ? amount.grams : 0;
	}

	return amounts;
}

function containsKnownUnit(token: string, units: readonly string[]): boolean {
	// Return true when the token contains a known unit as a standalone token.
	for (const unit of units) {
		if (unit === '') {
			continue;
		}

		let currentIndex = token.indexOf(unit);

		while (currentIndex !== -1) {
			const previousChar = token[currentIndex - 1];
			const nextChar = token[currentIndex + unit.length];
			if (!isLetter(previousChar) && !isLetter(nextChar)) {
				return true;
			}

			currentIndex = token.indexOf(unit, currentIndex + unit.length);
		}
	}

	return false;
}

export function getServingSizeValidationResult(
	servingSize: string | null | undefined,
	units: readonly string[]
): ServingSizeValidationResult {
	const normalizedServingSize = (servingSize ?? '').toLowerCase().trim();

	if (normalizedServingSize === '') {
		return 'valid';
	}

	if (normalizedServingSize.match(NUMBER_PATTERN) == null) {
		return 'missing-number';
	}

	const tokens = normalizedServingSize.split(NUMBER_PATTERN);
	let containsUnknownUnit = false;

	for (const token of tokens) {
		if (token.trim() === '') {
			continue;
		}

		if (containsKnownUnit(token, units)) {
			return 'valid';
		}

		if (LETTER_PATTERN.test(token)) {
			containsUnknownUnit = true;
		}
	}

	if (containsUnknownUnit) {
		return 'unknown-unit';
	}

	return 'missing-unit';
}

const energyMismatchAnalysis: AnalysisFunc = (nutrients) => {
	const kcalToKjFactor = 4.184;
	const energyKj = nutrimentNumber(nutrients['energy-kj']?.value_string);
	const energyKcal = nutrimentNumber(nutrients['energy-kcal']?.value_string);

	if (energyKj == null || energyKcal == null) {
		return [];
	}

	// Convert kJ to kcal: 1 kcal = 4.184 kJ
	const convertedKcal = energyKj / kcalToKjFactor;
	const convertedKj = energyKcal * kcalToKjFactor;
	const mismatch = Math.abs(convertedKcal - energyKcal) / ((convertedKcal + energyKcal) / 2);

	if (mismatch > 0.1) {
		return [
			{
				severity: 'warning',
				field: 'energy',
				title: 'Energy values in kJ and kcal differ by more than 10%',
				desc:
					`Either the kJ or kcal value is incorrect.` +
					` ${energyKj.toFixed(2)} kJ ->` +
					` ${convertedKcal.toFixed(2)} kcal;` +
					` ${energyKcal.toFixed(2)} kcal ->` +
					` ${convertedKj.toFixed(2)} kJ (difference: ${(mismatch * 100).toFixed(2)}%).`
			}
		];
	}
	return [];
};

const energyFromMacronutrientsAnalysis: AnalysisFunc = (nutrients) => {
	const macros = allGramAmounts(nutrients, [
		'proteins',
		'carbohydrates',
		'fat',
		'fiber',
		'alcohol'
	]);

	// A macro with an unknown unit makes the calculated energy meaningless.
	if (macros == null) {
		return [];
	}

	const calculatedKcal =
		macros.proteins * 4 +
		macros.carbohydrates * 4 +
		macros.fat * 9 +
		macros.fiber * 2 +
		macros.alcohol * 7;

	let energyKcal = nutrimentNumber(nutrients['energy-kcal']?.value_string);
	if (energyKcal == null) {
		const energyKj = nutrimentNumber(nutrients['energy-kj']?.value_string);
		if (energyKj != null) {
			energyKcal = energyKj / 4.184;
		}
	}

	if (energyKcal != null && energyKcal > 0 && calculatedKcal > 0) {
		const mismatch = Math.abs(calculatedKcal - energyKcal) / ((calculatedKcal + energyKcal) / 2);

		if (mismatch > 0.1) {
			return [
				{
					severity: 'warning',
					field: 'all',
					title: 'Energy from macronutrients differs from declared energy by more than 10%',
					desc:
						'Calculated: ' +
						calculatedKcal.toFixed(2) +
						' kcal, declared: ' +
						energyKcal.toFixed(2) +
						' kcal (difference: ' +
						(mismatch * 100).toFixed(2) +
						'%).'
				}
			];
		}
	}
	return [];
};

const sumOfMacroLessThan100g: AnalysisFunc = (nutrients) => {
	const macros = allGramAmounts(nutrients, [
		'proteins',
		'carbohydrates',
		'fat',
		'fiber',
		'alcohol',
		'salt'
	]);

	// A macro with an unknown unit makes the total unreliable, so do not report a false error.
	if (macros == null) {
		return [];
	}

	const total =
		macros.proteins +
		macros.carbohydrates +
		macros.fat +
		macros.fiber +
		macros.alcohol +
		macros.salt;

	if (total > 100) {
		return [
			{
				severity: 'error',
				title: 'Sum of macronutrients exceeds 100g',
				desc:
					`The total of proteins, carbohydrates, fat, fiber, alcohol, and salt is` +
					` ${total.toFixed(2)}g per 100g of product, which exceeds` +
					` the maximum of 100g.`,
				field: 'all'
			}
		];
	}
	return [];
};

const singleFieldLessThan100g: AnalysisFunc = (nutrients) => {
	const issues: Issue[] = [];
	const fields = [
		'proteins',
		'carbohydrates',
		'fat',
		'fiber',
		'alcohol',
		'salt',
		'sugars'
	] as const;
	for (const field of fields) {
		const amount = gramAmount(nutrients, field);

		if (amount.kind !== 'grams' || amount.grams <= 100) {
			continue;
		}

		issues.push({
			severity: 'error',
			title: `The value of ${field} exceeds 100g`,
			desc: `The amount of ${field} is ${amount.grams.toFixed(2)}g per 100g of product, which exceeds the maximum of 100g.`,
			field: field
		});
	}
	return issues;
};

function sugarsLessThanCarbs(nutrients: Nutrients): Issue[] {
	const sugars = gramAmount(nutrients, 'sugars');
	const carbs = gramAmount(nutrients, 'carbohydrates');

	if (sugars.kind !== 'grams' || carbs.kind !== 'grams' || sugars.grams <= carbs.grams) {
		return [];
	}

	return [
		{
			title: 'Sugars cannot be greater than total carbohydrates',
			desc:
				`The amount of sugars` +
				` (${sugars.grams.toFixed(2)}g)` +
				` exceeds the total carbohydrates` +
				` (${carbs.grams.toFixed(2)}g)` +
				` per 100g of product.`,
			severity: 'error',
			field: 'sugars'
		}
	];
}

/** Checks that the values cannot exceed the quantity they are declared for */
const massLimitAnalyses: AnalysisFunc[] = [sumOfMacroLessThan100g, singleFieldLessThan100g];

const analysisFunctions: AnalysisFunc[] = [
	energyMismatchAnalysis,
	energyFromMacronutrientsAnalysis,
	...massLimitAnalyses,
	sugarsLessThanCarbs
];

export function getNutritionIssues(nutrients: Nutrients, basis: HundredBasis = '100g'): Issue[] {
	// 100 ml of a dense product weighs more than 100 g, so no mass limit applies to it
	const analyses =
		basis === '100g'
			? analysisFunctions
			: analysisFunctions.filter((analysis) => !massLimitAnalyses.includes(analysis));

	return analyses.flatMap((analysis) => analysis(nutrients));
}
