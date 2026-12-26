import { describe, expect, it } from 'vitest';

import { toInputSetUpdates, toNutritionForm, type InputSet } from './nutritionSets';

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
