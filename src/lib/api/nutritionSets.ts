/**
 * Editing of the nutrition facts through the v3 `nutrition.input_sets` structure.
 *
 * Each input set holds the values as printed on the pack for one reference quantity, so the form
 * binds to them directly and no unit or basis conversion is needed.
 */
import type { ProductV3 } from '@openfoodfacts/openfoodfacts-nodejs';
import type { Client } from 'openapi-fetch';
import { createProductsApi, v3WriteError } from './product';

export type HundredBasis = '100g' | '100ml';
export type NutritionColumn = 'hundred' | 'serving';

/** Same names as the API, so a field is sent back exactly as the form holds it */
export type FormNutrient = { value_string: string; unit: string };

export type NutritionForm = {
	/** Whether the per 100 quantity is in grams or millilitres */
	hundredBasis: HundredBasis;
	/** Which columns the user chose to fill in */
	shown: Record<NutritionColumn, boolean>;
	hundred: Record<string, FormNutrient>;
	serving: Record<string, FormNutrient>;
};

export type InputSet = NonNullable<NonNullable<ProductV3['nutrition']>['input_sets']>[number];

export type InputSetUpdate = {
	source: 'packaging';
	preparation: 'as_sold';
	per: HundredBasis | 'serving';
	nutrients: Record<string, FormNutrient | null>;
};

type ProductPath = { path: { code: string } };
type Json<T> = { content: { 'application/json': T } };

// TODO: remove once the SDK has the v3.6 paths and accepts `nutrition` in the update body
type NutritionPaths = {
	'/api/v3.6/product/{code}': {
		get: {
			parameters: ProductPath & { query: { fields: 'nutrition' } };
			responses: { 200: Json<{ product?: Pick<ProductV3, 'nutrition'> }>; default: Json<unknown> };
		};
		patch: {
			parameters: ProductPath;
			requestBody: Json<{
				fields: 'updated';
				product: { nutrition: { input_sets: InputSetUpdate[] } };
			}>;
			responses: { 200: Json<unknown>; default: Json<unknown> };
		};
	};
};

/** The SDK client, typed with the endpoint it does not know about yet */
function createNutritionClient(fetch: typeof window.fetch) {
	return createProductsApi(fetch).apiv3.client as unknown as Client<NutritionPaths>;
}

export const NUTRITION_COLUMNS: NutritionColumn[] = ['hundred', 'serving'];

/** Energy can only be expressed in one unit, every other nutrient starts from grams */
export const ENERGY_UNITS: Partial<Record<string, string>> = {
	'energy-kcal': 'kcal',
	'energy-kj': 'kJ'
};

export function defaultUnit(id: string): string {
	return ENERGY_UNITS[id] ?? 'g';
}

/** Only the values declared on the pack, for the product as sold, are editable. */
export function toNutritionForm(inputSets: InputSet[]): NutritionForm {
	const packaging = inputSets.filter(
		(set) => set.source === 'packaging' && set.preparation === 'as_sold'
	);
	const hundredSet =
		packaging.find((set) => set.per === '100g') ?? packaging.find((set) => set.per === '100ml');
	const servingSet = packaging.find((set) => set.per === 'serving');

	/** The values of one input set as the form edits them: text, always with a unit */
	const toFormColumn = (set?: InputSet) =>
		Object.fromEntries(
			Object.entries(set?.nutrients ?? {}).map(([id, nutrient]) => [
				id,
				{
					value_string: String(nutrient.value_string ?? nutrient.value ?? ''),
					unit: nutrient.unit ?? defaultUnit(id)
				}
			])
		);

	return {
		hundredBasis: hundredSet?.per === '100ml' ? '100ml' : '100g',
		shown: { hundred: hundredSet != null || servingSet == null, serving: servingSet != null },
		hundred: toFormColumn(hundredSet),
		serving: toFormColumn(servingSet)
	};
}

/**
 * What differs between the loaded and the edited values of one column.
 * A nutrient the user emptied is `null`, which tells the server to delete it.
 */
function diffColumn(
	before: Record<string, FormNutrient>,
	after: Record<string, FormNutrient>
): InputSetUpdate['nutrients'] {
	const changes: InputSetUpdate['nutrients'] = {};

	for (const [id, field] of Object.entries(after)) {
		const previous = before[id];

		if (field.value_string === '') {
			// Nothing to delete if it had no value to begin with
			if (previous != null && previous.value_string !== '') changes[id] = null;
		} else if (field.value_string !== previous?.value_string || field.unit !== previous?.unit) {
			changes[id] = { ...field };
		}
	}

	return changes;
}

/** The input sets to send: one for each shown column that has changes. */
export function toInputSetUpdates(before: NutritionForm, after: NutritionForm): InputSetUpdate[] {
	return NUTRITION_COLUMNS.filter((column) => after.shown[column]).flatMap((column) => {
		const nutrients = diffColumn(before[column], after[column]);
		if (Object.keys(nutrients).length === 0) return [];

		return {
			source: 'packaging',
			preparation: 'as_sold',
			per: column === 'serving' ? 'serving' : after.hundredBasis,
			nutrients
		};
	});
}

/** The values as the server holds them once it has accepted the updates */
export function applyUpdates(form: NutritionForm, updates: InputSetUpdate[]): NutritionForm {
	const saved = { ...form };

	for (const { per, nutrients } of updates) {
		const column = per === 'serving' ? 'serving' : 'hundred';
		saved[column] = { ...saved[column] };

		for (const [id, field] of Object.entries(nutrients)) {
			if (field) saved[column][id] = field;
			else delete saved[column][id];
		}
	}

	return saved;
}

export async function getNutritionInputSets(
	fetch: typeof window.fetch,
	code: string
): Promise<InputSet[]> {
	const { data, response } = await createNutritionClient(fetch).GET('/api/v3.6/product/{code}', {
		params: { path: { code }, query: { fields: 'nutrition' } }
	});

	// A product that does not exist yet has no nutrition data
	if (response.status === 404) return [];
	// `error` is not set when the failed response has no body
	if (!response.ok) throw new Error(`Failed to load nutrition data (${response.status})`);

	return data?.product?.nutrition?.input_sets ?? [];
}

export async function updateNutritionV3(
	fetch: typeof window.fetch,
	code: string,
	inputSets: InputSetUpdate[]
): Promise<{ error?: string }> {
	const { data, error, response } = await createNutritionClient(fetch).PATCH(
		'/api/v3.6/product/{code}',
		{
			params: { path: { code } },
			body: { fields: 'updated', product: { nutrition: { input_sets: inputSets } } }
		}
	);

	const failure = v3WriteError(response, data, error);
	return failure ? { error: `Failed to update nutrition ${failure}` } : {};
}
