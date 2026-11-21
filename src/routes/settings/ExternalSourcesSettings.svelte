<script lang="ts">
	import { _, locale } from '#lib/i18n/index.js';
	import {
		getExternalSources,
		isExternalSourceInScope,
		type ExternalSource
	} from '#lib/api/externalSources.js';
	import {
		EXTERNAL_SOURCES_SETTINGS_ID,
		getLanguageCode,
		isExternalSourceEnabled,
		preferences,
		setExternalSourceEnabled
	} from '#lib/settings.js';

	import IconMdiOpenInNew from '@iconify-svelte/mdi/open-in-new';
	import IconMdiPuzzleOutline from '@iconify-svelte/mdi/puzzle-outline';
	import IconMdiShieldAccount from '@iconify-svelte/mdi/shield-account';
	import IconMdiShieldLockOutline from '@iconify-svelte/mdi/shield-lock-outline';

	// Only list the sources this user may use: public ones, plus restricted
	// ones (moderators, signed-in users) the API says they are in scope for.
	// Names and descriptions come back in the interface language.
	const sourcesPromise: Promise<ExternalSource[]> = $derived(
		getExternalSources(fetch, getLanguageCode($locale ?? undefined)).then((sources) =>
			sources.filter(isExternalSourceInScope)
		)
	);

	// The API returns a translated `section_title`, which the SDK types do not declare yet.
	function getSectionTitle(source: ExternalSource): string | undefined {
		return (source as ExternalSource & { section_title?: string }).section_title;
	}
</script>

<div id={EXTERNAL_SOURCES_SETTINGS_ID} class="card scroll-mt-24 bg-base-200 shadow-md">
	<div class="card-body">
		<h2 class="card-title flex items-center gap-2">
			<IconMdiPuzzleOutline class="h-6 w-6" aria-hidden="true" />
			{$_('settings.external_sources.title', { default: 'External sources' })}
			<span class="badge badge-sm">
				{$_('settings.external_sources.beta', { default: 'Beta' })}
			</span>
		</h2>
		<p class="text-sm text-base-content/70">
			{$_('settings.external_sources.description', {
				default:
					'Organizations outside Open Food Facts can add their own information to product pages. Choose which ones you want to see.'
			})}
		</p>

		<div class="mt-4 flex items-start gap-2 rounded-box bg-base-100 p-4 text-sm">
			<IconMdiShieldLockOutline class="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
			<p>
				{$_('settings.external_sources.privacy_note', {
					default:
						'A source is only contacted while it is turned on. When you open a product it covers, your browser contacts the provider directly. The provider receives the barcode, your language and your country, and can see your IP address.'
				})}
			</p>
		</div>

		{#await sourcesPromise}
			<div class="mt-6 flex items-center gap-2 text-sm text-base-content/70">
				<span class="loading loading-sm loading-spinner"></span>
				{$_('product.external_sources.loading', { default: 'Loading external sources…' })}
			</div>
		{:then sources}
			{#if sources.length === 0}
				<p class="mt-6 text-sm text-base-content/70">
					{$_('settings.external_sources.empty', {
						default: 'There are no external sources available to you yet.'
					})}
				</p>
			{:else}
				<ul class="mt-6 space-y-4">
					{#each sources as source (source.id)}
						{const toggleId = $derived(`external-source-toggle-${source.id}`)}
						{const enabled = $derived(isExternalSourceEnabled($preferences, source.id))}
						<li class="rounded-box border border-base-300 bg-base-100 p-4">
							<div class="flex items-start gap-3 sm:gap-4">
								<!-- The provider's logo is only loaded once its source is on, so a source that is off is never contacted. -->
								<div
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-base-200 p-2 sm:h-12 sm:w-12"
								>
									{#if source.icon_url && enabled}
										<img
											class="h-full w-full object-contain"
											src={source.icon_url}
											alt=""
											loading="lazy"
										/>
									{:else}
										<IconMdiPuzzleOutline class="h-6 w-6 text-base-content/50" aria-hidden="true" />
									{/if}
								</div>
								<div class="min-w-0 grow">
									<label for={toggleId} class="cursor-pointer font-semibold text-base-content">
										{source.name}
									</label>
									{#if source.provider_name && source.provider_name !== source.name}
										<p class="text-sm text-base-content/70">{source.provider_name}</p>
									{/if}
								</div>
								<input
									id={toggleId}
									type="checkbox"
									class="toggle shrink-0 toggle-primary"
									checked={enabled}
									onchange={(e) => setExternalSourceEnabled(source.id, e.currentTarget.checked)}
								/>
							</div>
							<!-- Full row width on small screens; indented from sm up to line up with the name. -->
							<div class="mt-2 sm:pl-16">
								{#if source.description}
									<p class="text-sm">{source.description}</p>
								{/if}
								<div class="mt-3 flex flex-wrap gap-2">
									{#if getSectionTitle(source)}
										<span class="badge border-base-300 bg-base-200 badge-sm">
											{getSectionTitle(source)}
										</span>
									{/if}
									{#if source.scope === 'moderators'}
										<span class="badge gap-1 border-base-300 bg-base-200 badge-sm">
											<IconMdiShieldAccount class="h-3.5 w-3.5" aria-hidden="true" />
											{$_('settings.external_sources.moderators_only', {
												default: 'Moderators only'
											})}
										</span>
									{/if}
									{#if source.provider_website}
										<a
											href={source.provider_website}
											target="_blank"
											rel="noopener"
											class="badge gap-1 border-base-300 bg-base-100 badge-sm text-base-content/70 hover:bg-base-200"
										>
											{$_('product.external_sources.provider_website', {
												default: 'Provider website'
											})}
											<IconMdiOpenInNew class="h-3.5 w-3.5" aria-hidden="true" />
										</a>
									{/if}
									{#if source.privacy_policy_url}
										<a
											href={source.privacy_policy_url}
											target="_blank"
											rel="noopener"
											class="badge gap-1 border-base-300 bg-base-100 badge-sm text-base-content/70 hover:bg-base-200"
										>
											{$_('product.external_sources.privacy_policy', {
												default: 'Privacy policy'
											})}
											<IconMdiOpenInNew class="h-3.5 w-3.5" aria-hidden="true" />
										</a>
									{/if}
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		{/await}
	</div>
</div>
