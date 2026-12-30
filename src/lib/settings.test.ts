import { describe, expect, it } from 'vitest';
import { migratePreferences } from './settings';

type Prefs = Parameters<typeof migratePreferences>[0];

describe('migratePreferences', () => {
	it('adds bulkActions turned off for users on version 8, keeping their other settings', () => {
		const stored = {
			version: 8,
			locale: 'fr',
			country: 'fr',
			currency: 'EUR',
			nutriscoreInfluence: 70,
			ecoscoreInfluence: 20,
			novaGroupInfluence: 10,
			prices: { authToken: 'token' },
			editing: { expandAllSections: false },
			displayPricesInSearch: false,
			productSidebarVisible: false,
			hideModeratorTools: true
		} as Prefs;

		const migrated = migratePreferences(structuredClone(stored));

		expect(migrated).toEqual({
			...stored,
			version: 10,
			editing: { expandAllSections: false, monospaceIngredients: false },
			bulkActions: false
		});
	});

	it('adds bulkActions for users on version 9 without resetting monospaceIngredients', () => {
		const stored = {
			version: 9,
			editing: { expandAllSections: false, monospaceIngredients: true }
		} as Prefs;

		const migrated = migratePreferences(structuredClone(stored));

		expect(migrated).toEqual({ ...stored, version: 10, bulkActions: false });
	});

	it('turns bulkActions off when migrating from an old version', () => {
		const migrated = migratePreferences({ version: 2, country: 'world' } as Prefs);

		expect(migrated.version).toBe(10);
		expect(migrated.bulkActions).toBe(false);
	});

	it('leaves preferences that are already on the latest version unchanged', () => {
		const current = { version: 10, bulkActions: true } as Prefs;

		expect(migratePreferences(structuredClone(current))).toEqual(current);
	});
});
