import { describe, expect, it } from 'vitest';

import {
	defaultUnit,
	getNutritionInputSets,
	toInputSetUpdates,
	toNutritionForm,
	updateNutritionV3,
	type InputSet
} from './nutritionSets';

const inputSets: InputSet[] = [
	{
		source: 'packaging',
		preparation: 'as_sold',
		per: '100ml',
		nutrients: {
			fat: { value_string: '1.50', unit: 'g' },
			calcium: { value_string: '153', unit: 'mg' }
		}
	},
	{ source: 'estimate', preparation: 'as_sold', per: '100g', nutrients: { iron: { value: 1 } } }
];

/** Loads the form, lets the test edit it, and returns what would be saved. */
function changesAfter(edit: (form: ReturnType<typeof toNutritionForm>) => void) {
	const form = toNutritionForm(inputSets);
	edit(form);
	return toInputSetUpdates(toNutritionForm(inputSets), form);
}

describe('nutrition editing', () => {
	it('shows the values declared on the pack, as typed', () => {
		const form = toNutritionForm(inputSets);

		expect(form.hundred).toEqual({
			fat: { value_string: '1.50', unit: 'g' },
			calcium: { value_string: '153', unit: 'mg' }
		});
		expect(form.shown).toEqual({ hundred: true, serving: false });
	});

	it('sends nothing when nothing was edited', () => {
		expect(changesAfter(() => {})).toEqual([]);
	});

	it('sends only the edited nutrient, on the basis of the product', () => {
		const changes = changesAfter((form) => (form.hundred.fat.value_string = '2'));

		expect(changes).toEqual([
			expect.objectContaining({
				per: '100ml',
				nutrients: { fat: { value_string: '2', unit: 'g' } }
			})
		]);
	});

	it('removes a cleared nutrient', () => {
		const changes = changesAfter((form) => (form.hundred.fat.value_string = ''));

		expect(changes[0].nutrients).toEqual({ fat: null });
	});

	it('sends both bases when both are filled in', () => {
		const changes = changesAfter((form) => {
			form.shown.serving = true;
			form.hundred.fat.value_string = '2';
			form.serving.fat = { value_string: '5', unit: 'g' };
		});

		expect(changes.map((set) => [set.per, set.nutrients.fat])).toEqual([
			['100ml', { value_string: '2', unit: 'g' }],
			['serving', { value_string: '5', unit: 'g' }]
		]);
	});

	it('does not send a column the user unchecked', () => {
		const changes = changesAfter((form) => {
			form.serving.fat = { value_string: '5', unit: 'g' };
		});

		expect(changes).toEqual([]);
	});
});

describe('values stored in older shapes', () => {
	const energyOnly: InputSet[] = [
		{
			source: 'packaging',
			preparation: 'as_sold',
			per: '100g',
			nutrients: { energy: { value_string: '1000', unit: 'kJ' } }
		}
	];

	it('shows a generic energy value and leaves it alone until it is edited', () => {
		const form = toNutritionForm(energyOnly);

		expect(form.hundred['energy-kj'].value_string).toBe('1000');
		expect(toInputSetUpdates(toNutritionForm(energyOnly), form)).toEqual([]);
	});

	it.each([
		['1100', { energy: null, 'energy-kj': { value_string: '1100', unit: 'kJ' } }],
		['', { energy: null, 'energy-kj': null }]
	])('replaces the generic energy value when it is changed to "%s"', (value, expected) => {
		const form = toNutritionForm(energyOnly);
		form.hundred['energy-kj'].value_string = value;

		expect(toInputSetUpdates(toNutritionForm(energyOnly), form)[0].nutrients).toEqual(expected);
	});

	it('shows a value written with a decimal comma', () => {
		const form = toNutritionForm([
			{ ...energyOnly[0], nutrients: { fat: { value_string: '1,5', unit: 'g' } } }
		]);

		expect(form.hundred.fat.value_string).toBe('1.5');
	});
});

describe('units of a new value', () => {
	// The server silently drops a value sent in a unit it does not accept for that nutrient
	it.each([
		['alcohol', undefined, '% vol'],
		['fruits-vegetables-nuts', 'g', '%'],
		['ph', '', ''],
		['calcium', 'mg', 'mg'],
		['fat', undefined, 'g']
	])('suggests a unit the server accepts for %s', (id, catalogUnit, expected) => {
		expect(defaultUnit(id, catalogUnit)).toBe(expected);
	});
});

describe('nutrition requests', () => {
	// The API client reports no error for a failed response without a body
	const failingFetch = async () =>
		new Response(null, { status: 500, headers: { 'Content-Length': '0' } });

	it('does not take an empty error response for missing nutrition data', async () => {
		await expect(getNutritionInputSets(failingFetch, '1')).rejects.toThrow('500');
	});

	it('reports an empty error response as a failed save', async () => {
		const result = await updateNutritionV3(failingFetch, '1', []);

		expect(result.error).toContain('500');
	});

	it.each([
		['success', false],
		['success_with_warnings', false],
		['success_with_errors', true],
		['failure', true]
	])('reads the status "%s" of an accepted request', async (status, failed) => {
		const fetch = async () => Response.json({ status, errors: [] });

		const result = await updateNutritionV3(fetch, '1', []);

		expect(result.error != null).toBe(failed);
	});
});
