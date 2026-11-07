<script lang="ts">
	import GitHubCommits from './GitHubCommits.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { formatUrlLocation, parseUrlLocation, stripUrlLocation } from '#lib/url-location.js';
	import { getLanguageCode, preferences } from '#lib/settings.js';
	import { getLocaleLabel } from '#lib/languages.js';
	import { _ } from '#lib/i18n/index.js';
	import { availableLocales, getLocale, getLocaleForUrl, locale } from '#lib/i18n/index.js';
	import PreferencesForm from '#lib/ui/preferences/PreferencesForm.svelte';
	import Tabs from '#lib/ui/Tabs.svelte';
	import { personalizedSearch, type AttributeGroup } from '#lib/stores/preferencesStore.js';
	import { userInfo, getPermissionsCtx } from '#lib/stores/user.js';
	import Metadata from '#lib/Metadata.svelte';
	import { COMMIT_SHA } from '#lib/const.js';
	import { getCurrencyForCountry } from '#lib/currencies/country-currency.js';
	import IconMdiInformation from '@iconify-svelte/mdi/information';

	import IconMdiAccount from '@iconify-svelte/mdi/account';
	import IconMaterialTranslate from '@iconify-svelte/material-symbols/translate';
	import IconMaterialPublic from '@iconify-svelte/material-symbols/public';
	import IconMaterialUniversalCurrencyAlt from '@iconify-svelte/material-symbols/universal-currency-alt';
	import IconMdiGithub from '@iconify-svelte/mdi/github';
	import IconMdiTools from '@iconify-svelte/mdi/tools';
	import IconMdiCog from '@iconify-svelte/mdi/cog';
	import IconMdiPencil from '@iconify-svelte/mdi/pencil';
	import IconMdiHeart from '@iconify-svelte/mdi/heart';
	import IconMdiShieldAccount from '@iconify-svelte/mdi/shield-account';

	import type { PageProps } from './$types';

	const GITHUB_REPO_URL = 'https://github.com/openfoodfacts/openfoodfacts-explorer';
	const APP_VERSION = import.meta.env.BUILD_VERSION;

	const TABS = [
		{ label: 'account', i18nKey: 'settings.tab.account', icon: IconMdiAccount },
		{ label: 'general', i18nKey: 'settings.tab.general', icon: IconMdiCog },
		{ label: 'editing', i18nKey: 'settings.tab.editing', icon: IconMdiPencil },
		{ label: 'preferences', i18nKey: 'settings.tab.preferences', icon: IconMdiHeart },
		{ label: 'developer', i18nKey: 'settings.tab.developer', icon: IconMdiTools }
	] as const;

	let { data }: PageProps = $props();
	let { attributeGroups } = $derived(data);

	let activeTab = $state<'account' | 'general' | 'editing' | 'preferences' | 'developer'>(
		'account'
	);
	let permissions = $derived(getPermissionsCtx());
	let currentLocation = $derived(parseUrlLocation(page.url.pathname));

	let localeOptions = $derived(
		availableLocales.map((code) => ({
			code,
			label: getLocaleLabel(code, Object.values(data.languages))
		}))
	);

	function getSelectedLocale(): string {
		return getLocaleForUrl(page.url, $preferences.locale);
	}

	function handleLocaleChange(event: Event) {
		const selectedLocale = (event.currentTarget as HTMLSelectElement).value;
		preferences.update((current) => ({ ...current, locale: selectedLocale }));
		locale.set(selectedLocale);
		navigateToLocation(getLanguageCode(selectedLocale), currentLocation?.country ?? 'world');
	}

	function navigateToLocation(language: string, country: string) {
		const targetLocation = formatUrlLocation(country, language);
		const path = stripUrlLocation(page.url.pathname);
		void goto(`/${targetLocation}${path === '/' ? '' : path}${page.url.search}${page.url.hash}`);
	}

	// The suggestion remembers the country it was made for, so going Back to another
	// country's settings URL (which reuses this component) does not show a stale hint.
	let currencySuggestion = $state<{ country: string; currency: string } | null>(null);
	let suggestedCurrency = $derived(
		currencySuggestion?.country === (currentLocation?.country ?? 'world')
			? currencySuggestion.currency
			: null
	);

	function handleCountryChange(event: Event) {
		const country = (event.currentTarget as HTMLSelectElement).value;
		preferences.update((current) => ({ ...current, country }));

		const currency = getCurrencyForCountry(country);
		currencySuggestion =
			currency != null && currency !== $preferences.currency && data.currencies.includes(currency)
				? { country, currency }
				: null;

		const activeLanguage = currentLocation?.language ?? getLanguageCode(getLocale());
		navigateToLocation(activeLanguage, country);
	}

	function acceptSuggestedCurrency() {
		if (suggestedCurrency == null) return;
		$preferences.currency = suggestedCurrency;
		currencySuggestion = null;
	}

	function handleCurrencyChange(event: Event) {
		$preferences.currency = (event.currentTarget as HTMLSelectElement).value;
		currencySuggestion = null;
	}
</script>

<Metadata title={$_('settings.page_title')} description={$_('settings.page_description')} />

<div class="min-h-screen bg-base-100">
	<div class="mx-auto max-w-4xl px-4 py-8">
		<div class="mb-8">
			<h1 class="text-4xl font-bold text-base-content">{$_('settings_link')}</h1>
			<p class="mt-2 text-base-content/70">
				{$_('settings.subtitle')}
			</p>
		</div>

		<Tabs
			tabs={TABS}
			{activeTab}
			groupName="settings-tabs"
			onTabChange={(tab) => {
				activeTab = tab as typeof activeTab;
			}}
		/>

		<div
			role="tabpanel"
			id="tabpanel-account"
			aria-labelledby="tab-account"
			class="space-y-6"
			class:hidden={activeTab !== 'account'}
		>
			<div class="card bg-base-200 shadow-md">
				<div class="card-body">
					<h2 class="card-title flex items-center gap-2">
						<IconMdiAccount class="h-6 w-6" aria-hidden="true" />
						{$_('settings.section_user')}
					</h2>

					{#if $userInfo}
						<div class="mt-4 space-y-4">
							<div>
								<p class="text-sm text-base-content/70">{$_('settings.username')}</p>
								<p class="text-lg font-semibold">{$userInfo.preferred_username}</p>
							</div>
							<div>
								<p class="mb-2 text-sm text-base-content/70">{$_('settings.email')}</p>
								<p class="text-lg font-semibold">{$userInfo.email}</p>
							</div>
							{#if $userInfo.roles && $userInfo.roles.length > 0}
								<div>
									<p class="mb-2 text-sm text-base-content/70">{$_('settings.roles')}</p>
									<div class="flex flex-wrap gap-2">
										{#each $userInfo.roles as role (role)}
											<span class="badge badge-primary">
												{role}
											</span>
										{/each}
									</div>
								</div>
							{/if}
						</div>
					{:else}
						<div class="alert alert-info">
							<div>
								<p class="text-sm">{$_('settings.not_logged_in')}</p>
							</div>
						</div>
					{/if}
				</div>
			</div>
			{#if permissions.isModerator}
				<div class="card bg-base-200 shadow-md">
					<div class="card-body">
						<h2 class="card-title flex items-center gap-2">
							<IconMdiShieldAccount class="h-6 w-6" aria-hidden="true" />
							{$_('settings.section_moderation', { default: 'Moderation' })}
						</h2>

						<div class="mt-6 space-y-6">
							<div class="form-control">
								<label class="label cursor-pointer">
									<span class="label-text font-semibold">
										{$_('settings.moderator_mode', { default: 'Moderator Mode' })}
									</span>
									<input
										id="moderator-mode-toggle"
										type="checkbox"
										class="toggle toggle-primary"
										checked={!$preferences.hideModeratorTools}
										onchange={(e) => {
											$preferences.hideModeratorTools = !e.currentTarget.checked;
										}}
									/>
								</label>
								<p class="mt-1 text-xs text-base-content/70">
									{$_('settings.enable_moderator_mode_help', {
										default:
											'Show moderator-only tools when editing products, such as barcode correction, image management and product deletion.'
									})}
								</p>
							</div>
						</div>
					</div>
				</div>
			{/if}
			<div class="card bg-primary text-primary-content shadow-md">
				<div class="card-body">
					<p class="mb-4">{$_('settings.github_help_text')}</p>
					<a
						class="btn btn-primary"
						href={GITHUB_REPO_URL}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={$_('settings.github_link')}
					>
						<IconMdiGithub class="h-5 w-5" aria-hidden="true" />
						<span>{$_('settings.github_cta')}</span>
					</a>
					<p class="mt-4 text-sm text-primary-content/80">
						{#if COMMIT_SHA !== 'unknown'}
							<a
								class="link font-mono"
								href={`${GITHUB_REPO_URL}/commit/${COMMIT_SHA}`}
								target="_blank"
								rel="noopener noreferrer"
								title={COMMIT_SHA}
								aria-label={$_('settings.app_commit_link', {
									default: 'View commit {sha} on GitHub',
									values: { sha: COMMIT_SHA }
								})}
							>
								{$_('settings.app_version', {
									default: 'Version {version}',
									values: { version: APP_VERSION }
								})}
							</a>
						{:else}
							{$_('settings.app_version', {
								default: 'Version {version}',
								values: { version: APP_VERSION }
							})}
						{/if}
					</p>
					{#if COMMIT_SHA !== 'unknown'}
						<GitHubCommits sha={COMMIT_SHA} repoUrl={GITHUB_REPO_URL} />
					{/if}
				</div>
			</div>
		</div>

		<div
			role="tabpanel"
			id="tabpanel-general"
			aria-labelledby="tab-general"
			class="card bg-base-200 shadow-md"
			class:hidden={activeTab !== 'general'}
		>
			<div class="card-body">
				<h2 class="card-title flex items-center gap-2">
					<IconMdiCog class="h-6 w-6" aria-hidden="true" />
					{$_('settings.section_general')}
				</h2>

				<div class="mt-6 space-y-6">
					<div class="form-control">
						<label class="label">
							<span class="label-text flex items-center gap-2 font-semibold">
								<IconMaterialTranslate class="h-5 w-5" aria-hidden="true" />
								{$_('general.language')}
							</span>
						</label>
						<select
							class="select-bordered select w-full"
							name="lang-select"
							value={getSelectedLocale()}
							onchange={handleLocaleChange}
						>
							{#each localeOptions as localeOption (localeOption.code)}
								<option value={localeOption.code}>
									{localeOption.label}
								</option>
							{/each}
						</select>
					</div>

					<div class="form-control">
						<label class="label">
							<span class="label-text flex items-center gap-2 font-semibold">
								<IconMaterialPublic class="h-5 w-5" aria-hidden="true" />
								{$_('general.country')}
							</span>
						</label>
						<select
							name="country-select"
							class="select-bordered select w-full"
							value={currentLocation?.country ?? 'world'}
							onchange={handleCountryChange}
						>
							<option value="world" selected={(currentLocation?.country ?? 'world') === 'world'}>
								{$_('world_option')}
							</option>

							{#each Object.keys(data.countries).toSorted() as countryKey (countryKey)}
								{@const country = data.countries[countryKey]}
								{@const code2 = country.country_code_2.en}
								<option
									value={code2}
									selected={currentLocation?.country === code2}
									class="overflow-hidden text-ellipsis"
								>
									{country.name['en']}
								</option>
							{/each}
						</select>
					</div>

					<div class="form-control">
						<label class="label">
							<span class="label-text flex items-center gap-2 font-semibold">
								<IconMaterialUniversalCurrencyAlt class="h-5 w-5" aria-hidden="true" />
								{$_('general.currency')}
							</span>
						</label>
						<select
							name="currency-select"
							class="select-bordered select w-full"
							value={$preferences.currency}
							onchange={handleCurrencyChange}
						>
							{#each data.currencies as currency (currency)}
								<option value={currency} selected={$preferences.currency === currency}>
									{currency}
								</option>
							{/each}
						</select>
						{#if suggestedCurrency}
							<div class="mt-3 alert alert-info" role="alert" aria-live="polite">
								<IconMdiInformation class="h-5 w-5 shrink-0" aria-hidden="true" />
								<span class="text-sm">
									{$_('settings.currency_suggestion', {
										default: 'The official currency of this country is {currency}.',
										values: { currency: suggestedCurrency }
									})}
								</span>
								<div class="flex gap-2">
									<button
										type="button"
										class="btn btn-primary btn-sm"
										onclick={acceptSuggestedCurrency}
									>
										{$_('settings.currency_suggestion_accept', {
											default: 'Switch to {currency}',
											values: { currency: suggestedCurrency }
										})}
									</button>
									<button
										type="button"
										class="btn btn-ghost btn-sm"
										onclick={() => (currencySuggestion = null)}
									>
										{$_('settings.currency_suggestion_dismiss', {
											default: 'Keep {currency}',
											values: { currency: $preferences.currency }
										})}
									</button>
								</div>
							</div>
						{/if}
					</div>
				</div>
			</div>
		</div>

		<div
			role="tabpanel"
			id="tabpanel-editing"
			aria-labelledby="tab-editing"
			class="card bg-base-200 shadow-md"
			class:hidden={activeTab !== 'editing'}
		>
			<div class="card-body">
				<h2 class="card-title flex items-center gap-2">
					<IconMdiPencil class="h-6 w-6" aria-hidden="true" />
					{$_('settings.section_editing')}
				</h2>

				<div class="mt-6 space-y-6">
					<div class="form-control">
						<label class="label cursor-pointer">
							<span class="label-text font-semibold">{$_('settings.expand_all_sections')}</span>
							<input
								id="expanded-sections"
								type="checkbox"
								class="toggle toggle-primary"
								bind:checked={$preferences.editing.expandAllSections}
							/>
						</label>
						<p class="mt-1 text-xs text-base-content/70">
							{$_('settings.expand_all_sections_help')}
						</p>
					</div>

					<div class="form-control">
						<label class="label cursor-pointer">
							<span class="label-text font-semibold">
								{$_('settings.display_prices_in_search')}
							</span>
							<input
								id="display-prices"
								type="checkbox"
								class="toggle toggle-primary"
								bind:checked={$preferences.displayPricesInSearch}
							/>
						</label>
						<p class="mt-1 text-xs text-base-content/70">
							{$_('settings.display_prices_in_search_help')}
						</p>
					</div>
				</div>
			</div>
		</div>

		<div
			role="tabpanel"
			id="tabpanel-preferences"
			aria-labelledby="tab-preferences"
			class="card bg-base-200 shadow-md"
			class:hidden={activeTab !== 'preferences'}
		>
			<div class="card-body">
				<h2 class="card-title flex items-center gap-2">
					<IconMdiHeart class="h-6 w-6" aria-hidden="true" />
					{$_('settings.food_preferences', { default: 'Food preferences' })}
				</h2>

				<div class="mt-6 rounded-box border border-base-300 bg-base-100 p-4">
					<label class="flex cursor-pointer items-center justify-between gap-4">
						<span class="font-semibold text-base-content">
							{$_('preferences.classify_products', {
								default: 'Classify products according to your preferences'
							})}
						</span>
						<input
							id="classify-products-toggle"
							type="checkbox"
							class="toggle toggle-primary"
							bind:checked={$personalizedSearch.classifyProductsEnabled}
						/>
					</label>
					<p class="mt-1 text-xs text-base-content/70">
						{$_('preferences.classify_products_desc', {
							default: 'Enable personalized product classification based on your preferences.'
						})}
					</p>
				</div>

				<div class="mt-6">
					<PreferencesForm groups={attributeGroups as AttributeGroup[]} />
				</div>
			</div>
		</div>

		<div
			role="tabpanel"
			id="tabpanel-developer"
			aria-labelledby="tab-developer"
			class="space-y-6"
			class:hidden={activeTab !== 'developer'}
		>
			{#if permissions.isAdmin}
				<div class="card bg-base-200 shadow-md">
					<div class="card-body">
						<h2 class="card-title flex items-center gap-2">
							<IconMdiTools class="h-6 w-6" aria-hidden="true" />
							{$_('settings.admin_tools.title', { default: 'Admin tools' })}
						</h2>

						<p class="mt-4 text-sm text-base-content/70">
							{$_('settings.admin_tools.description', {
								default: 'Useful links for Open Food Facts administrators'
							})}
						</p>

						<div class="mt-6 flex flex-wrap gap-3">
							<a
								class="btn btn-outline"
								href="https://world.openfoodfacts.org/cgi/display_org_table.pl"
								target="_blank"
								rel="noopener noreferrer"
							>
								{$_('settings.admin_tools.organization_table', { default: 'Organization table' })}
							</a>
							<a
								class="btn btn-outline"
								href="https://world.openfoodfacts.org/cgi/recent_changes.pl"
								target="_blank"
								rel="noopener noreferrer"
							>
								{$_('settings.admin_tools.recent_changes', { default: 'Recent changes' })}
							</a>
							<a
								class="btn btn-outline"
								href="https://world.openfoodfacts.org/cgi/top_translators.pl"
								target="_blank"
								rel="noopener noreferrer"
							>
								{$_('settings.admin_tools.top_translators', { default: 'Top translators' })}
							</a>
						</div>
					</div>
				</div>
			{:else}
				<div class="alert alert-warning">
					<div>
						<p class="font-semibold">{$_('settings.dev_access_denied')}</p>
						<p class="mt-1 text-sm">{$_('settings.dev_access_message')}</p>
					</div>
				</div>
			{/if}
		</div>
	</div>
</div>
