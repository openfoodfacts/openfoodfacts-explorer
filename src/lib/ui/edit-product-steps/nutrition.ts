import type { Product } from '#lib/api.js';

export type IssueSeverity = 'warning' | 'error';

export type Issue = {
	severity: IssueSeverity;
	field?: string; // e.g., 'energy', 'proteins', 'all', etc.
	title: string;
	desc?: string;
};

type ServingSizeValidationResult = 'valid' | 'missing-number' | 'missing-unit' | 'unknown-unit';

type AnalysisFunc = (product: Product) => Issue[];

const GRAMS_PER_UNIT: Record<string, number> = { g: 1, mg: 0.001, µg: 0.000001 };

export function nutrientAmountInGrams(
	value: number | string,
	unit: string | number = 'g'
): number | string {
	if (value === '') return '';
	return Number((Number(value) * (GRAMS_PER_UNIT[unit] ?? 1)).toPrecision(15));
}

export function nutrientAmountForDisplay(
	value: number | string | undefined,
	unit: string | number = 'g'
) {
	if (value == null || value === '') return '';
	return Number((Number(value) / (GRAMS_PER_UNIT[unit] ?? 1)).toPrecision(15));
}

export function nutrimentsForSave(product: Product, original?: Product['nutriments']) {
	const suffix = `_${product.nutrition_data_per ?? '100g'}`;
	const entries: Product['nutriments'] = { ...product.nutriments };

	// The v2 SDK infers the serving basis from suffixed keys and pairs those
	// values with the declared units. Restore the label amount only if the amount and unit are unchanged.
	for (const [key, value] of Object.entries(product.nutriments)) {
		if ((key.endsWith('_100g') || key.endsWith('_serving')) && !key.endsWith(suffix)) {
			delete entries[key];
		} else if (key.endsWith(suffix)) {
			const nutrient = key.slice(0, -suffix.length);
			if (nutrient === 'energy-kj' || nutrient === 'energy-kcal') continue;
			const unitKey = `${nutrient}_unit`;
			if (value === original?.[key] && product.nutriments[unitKey] === original?.[unitKey]) {
				entries[key] = product.nutriments[`${nutrient}_value`] ?? value;
			} else {
				entries[key] = nutrientAmountForDisplay(value, product.nutriments[unitKey]);
			}
		}
	}

	for (const [key, value] of Object.entries(product.nutriments)) {
		if (
			!key.includes('_') &&
			!['energy', 'energy-kj', 'energy-kcal'].includes(key) &&
			(value !== original?.[key] ||
				product.nutriments[`${key}${suffix}`] !== original?.[`${key}${suffix}`])
		) {
			// The write endpoint treats an explicit blank as a clear and an omitted field as unchanged.
			entries[`${key}${suffix}`] = nutrientAmountForDisplay(
				value,
				product.nutriments[`${key}_unit`]
			);
		}
	}

	// The server maps the legacy energy field to the unit-specific field on write.
	const legacyUnit = entries.energy_unit?.toLowerCase() || 'kj';
	if (entries[`energy-${legacyUnit}${suffix}`] !== undefined) {
		delete entries[`energy${suffix}`];
	}

	return entries;
}

function readAmount(value: string | number | undefined): number | undefined {
	if (value == null || (typeof value === 'string' && value.trim() === '')) return undefined;
	const amount = Number(value);
	return Number.isFinite(amount) ? amount : undefined;
}

function readEnergy(product: Product, basis = product.nutrition_data_per ?? '100g') {
	return {
		kj: readAmount(
			product.nutriments?.[`energy-kj_${basis}`] ?? product.nutriments?.[`energy_${basis}`]
		),
		kcal: readAmount(product.nutriments?.[`energy-kcal_${basis}`])
	};
}

export function isMacronutrientEnergyCheckSkipped(product: Product): boolean {
	const { kj, kcal } = readEnergy(product);
	return (
		product.nutrition_data_per === 'serving' &&
		kj == null &&
		kcal == null &&
		['proteins', 'carbohydrates', 'fat', 'fibers', 'alcohol'].some(
			(key) => (readAmount(product.nutriments?.[key]) ?? 0) > 0
		)
	);
}

// Match numeric tokens so we can inspect the surrounding text for units.
const NUMBER_PATTERN = /\.\d+|\d+(?:[,.]\d+)?/g;
// Match characters that are letters in any language.
const LETTER_PATTERN = /\p{L}/u;

function isLetter(character: string | undefined): boolean {
	return character != null && LETTER_PATTERN.test(character);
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

const energyMismatchAnalysis: AnalysisFunc = (product) => {
	const kcalToKjFactor = 4.184;
	const declared = readEnergy(product);
	// Older serving products can lack serving energy. Check a per-100g pair
	// in that case, without mixing amounts from different bases.
	const { kj: energyKj, kcal: energyKcal } =
		product.nutrition_data_per === 'serving' && declared.kj == null && declared.kcal == null
			? readEnergy(product, '100g')
			: declared;

	if (energyKj != null && energyKcal != null) {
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
	}
	return [];
};

const energyFromMacronutrientsAnalysis: AnalysisFunc = (product) => {
	const protein = readAmount(product.nutriments?.proteins) ?? 0;
	const carbs = readAmount(product.nutriments?.carbohydrates) ?? 0;
	const fat = readAmount(product.nutriments?.fat) ?? 0;
	const fiber = readAmount(product.nutriments?.fibers) ?? 0;
	const alcohol = readAmount(product.nutriments?.alcohol) ?? 0;

	const calculatedKcal = protein * 4 + carbs * 4 + fat * 9 + fiber * 2 + alcohol * 7;

	const { kj, kcal } = readEnergy(product);
	const energyKcal = kcal ?? (kj == null ? undefined : kj / 4.184);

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

const sumOfMacroLessThan100g: AnalysisFunc = (product) => {
	const protein = readAmount(product.nutriments?.proteins) ?? 0;
	const carbs = readAmount(product.nutriments?.carbohydrates) ?? 0;
	const fat = readAmount(product.nutriments?.fat) ?? 0;
	const fiber = readAmount(product.nutriments?.fibers) ?? 0;
	const alcohol = readAmount(product.nutriments?.alcohol) ?? 0;
	const salt = readAmount(product.nutriments?.salt) ?? 0;

	const total = protein + carbs + fat + fiber + alcohol + salt;

	if (total > 100) {
		return [
			{
				severity: 'error',
				title: 'Sum of macronutrients exceeds 100g',
				desc:
					`The total of proteins, carbohydrates, fat, fibers, alcohol, and salt is` +
					` ${total.toFixed(2)}g per 100g of product, which exceeds` +
					` the maximum of 100g.`,
				field: 'all'
			}
		];
	}
	return [];
};

const singleFieldLessThan100g: AnalysisFunc = (product) => {
	const issues: Issue[] = [];
	const fields = [
		'proteins',
		'carbohydrates',
		'fat',
		'fibers',
		'alcohol',
		'salt',
		'sugars'
	] as const;
	for (const field of fields) {
		const value = readAmount(product.nutriments?.[field]) ?? 0;
		if (value > 100) {
			issues.push({
				severity: 'error',
				title: `The value of ${field} exceeds 100g`,
				desc: `The amount of ${field} is ${value.toFixed(2)}g per 100g of product, which exceeds the maximum of 100g.`,
				field: field
			});
		}
	}
	return issues;
};

function sugarsLessThanCarbs(product: Product): Issue[] {
	const sugars = readAmount(product.nutriments?.sugars);
	const carbs = readAmount(product.nutriments?.carbohydrates);
	if (sugars !== undefined && carbs !== undefined && sugars > carbs) {
		return [
			{
				title: 'Sugars cannot be greater than total carbohydrates',
				desc:
					`The amount of sugars` +
					` (${sugars.toFixed(2)}g)` +
					` exceeds the total carbohydrates` +
					` (${carbs.toFixed(2)}g)` +
					` per 100g of product.`,
				severity: 'error',
				field: 'sugars'
			}
		];
	}
	return [];
}

const analysisFunctions: AnalysisFunc[] = [
	energyMismatchAnalysis,
	energyFromMacronutrientsAnalysis,
	sumOfMacroLessThan100g,
	singleFieldLessThan100g,
	sugarsLessThanCarbs
];

export function getNutritionIssues(product: Product): Issue[] {
	let issues: Issue[] = [];
	for (const func of analysisFunctions) {
		issues = issues.concat(func(product));
	}
	return issues;
}
