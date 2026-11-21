import { persisted } from 'svelte-local-storage-store';
import { get } from 'svelte/store';

const DEFAULT_PREFERENCES = {
	version: 10,
	locale: undefined as string | undefined,
	country: 'world',
	currency: 'USD',
	nutriscoreInfluence: 50,
	ecoscoreInfluence: 50,
	novaGroupInfluence: 50,

	prices: {
		authToken: null as string | null
	},

	editing: {
		expandAllSections: true,
		monospaceIngredients: false
	},

	displayPricesInSearch: true,
	productSidebarVisible: true,

	hideModeratorTools: false,

	// External knowledge panel sources the user turned on, keyed by source id.
	// A provider is only contacted once its source is enabled.
	externalSources: {
		enabled: {} as Record<string, boolean>
	}
};

type Preferences = typeof DEFAULT_PREFERENCES;

export function getLanguageCode(locale: string | undefined): string {
	return locale?.replaceAll('_', '-').split('-')[0]?.toLowerCase() || 'en';
}

export const preferences = persisted('preferences', DEFAULT_PREFERENCES);

/** Id of the external sources card in Settings, so product pages can link to it. */
export const EXTERNAL_SOURCES_SETTINGS_ID = 'external-sources';

/** Whether the user turned this external source on. Sources are off by default. */
export function isExternalSourceEnabled(prefs: Preferences, sourceId: string): boolean {
	return prefs.externalSources?.enabled?.[sourceId] === true;
}

/** Turn one external source on or off, keeping the user's other choices. */
export function setExternalSourceEnabled(sourceId: string, enabled: boolean) {
	preferences.update((current) => ({
		...current,
		externalSources: {
			...current.externalSources,
			enabled: { ...current.externalSources?.enabled, [sourceId]: enabled }
		}
	}));
}

export function runPreferencesMigrations() {
	let prefs = get(preferences);
	const currentVersion = prefs.version || 0;

	// Apply migrations sequentially
	let maxVersion = currentVersion;
	for (const migration of MIGRATIONS) {
		if (migration.version > currentVersion) {
			console.info(`Migrating preferences to version ${migration.version}`);
			prefs = migration.upgrade(prefs);
			prefs.version = migration.version;
			maxVersion = Math.max(maxVersion, migration.version);
		}
	}

	// Ensure the version is set to the latest after all migrations
	prefs.version = maxVersion;

	// Update the store with migrated preferences
	preferences.set(prefs);
}

const MIGRATIONS: {
	version: number;
	upgrade: (pref: Preferences) => Preferences;
}[] = [
	{
		version: 1,
		upgrade: (preferences) => {
			// @ts-expect-error - legacy migration schema
			preferences.editing = {
				expandAllSections: false
			};
			return preferences;
		}
	},
	{
		version: 2,
		upgrade: (preferences) => {
			if (!('moderator' in preferences)) {
				// @ts-expect-error - adding new field
				preferences.moderator = false;
			}
			return preferences;
		}
	},
	{
		// 2026-02-06: Migrating to full OAuth tokens, removing username/password
		version: 3,
		upgrade: (preferences) => {
			if ('username' in preferences) {
				delete preferences.username;
			}
			if ('password' in preferences) {
				delete preferences.password;
			}
			if ('folksonomy' in preferences) {
				delete preferences.folksonomy;
			}
			return preferences;
		}
	},
	{
		version: 4,
		upgrade: (preferences) => {
			if (!('displayPricesInSearch' in preferences)) {
				// @ts-expect-error - adding new field
				preferences.displayPricesInSearch = true;
			}
			return preferences;
		}
	},
	{
		version: 5,
		upgrade: (preferences) => {
			if (preferences.editing) {
				if (preferences.editing.expandAllSections === undefined) {
					preferences.editing.expandAllSections = true;
				}
			} else {
				// @ts-expect-error - legacy migration schema
				preferences.editing = {
					expandAllSections: true
				};
			}
			return preferences;
		}
	},
	{
		version: 6,
		upgrade: (preferences) => {
			if (!('productSidebarVisible' in preferences)) {
				// @ts-expect-error - adding new field
				preferences.productSidebarVisible = true;
			}
			return preferences;
		}
	},
	{
		// 2026-08-26: Store the UI locale separately from the API language code.
		version: 7,
		upgrade: (preferences) => {
			const legacyPreferences = preferences as Preferences & { lang?: string };
			if (legacyPreferences.locale == null && legacyPreferences.lang != null) {
				legacyPreferences.locale = legacyPreferences.lang;
			}
			delete legacyPreferences.lang;
			return preferences;
		}
	},
	{
		// 2026-10-02: Replace the opt-in `moderator` flag with an opt-out `hideModeratorTools` flag.
		version: 8,
		upgrade: (preferences) => {
			const legacyPreferences = preferences as Preferences & { moderator?: boolean };
			delete legacyPreferences.moderator;
			legacyPreferences.hideModeratorTools = false;
			return preferences;
		}
	},
	{
		version: 9,
		upgrade: (preferences) => {
			if (preferences.editing) {
				preferences.editing.monospaceIngredients = false;
			} else {
				preferences.editing = {
					expandAllSections: true,
					monospaceIngredients: false
				};
			}
			return preferences;
		}
	},
	{
		// External knowledge panel sources are opt-in, per source.
		version: 10,
		upgrade: (preferences) => {
			if (preferences.externalSources?.enabled == null) {
				preferences.externalSources = { enabled: {} };
			}
			return preferences;
		}
	}
];
