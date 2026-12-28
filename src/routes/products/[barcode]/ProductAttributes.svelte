<script lang="ts">
	import { resolve } from '#lib/paths.js';
	import { _ } from '#lib/i18n/index.js';
	import type { ProductAttributeForScoringGroup } from '#lib/api/product.js';
	import type { KnowledgePanels } from '#lib/api/knowledgepanels.js';
	import { calculateScore } from '#lib/scoring.js';
	import {
		getPreferenceRows,
		getScoringDefaults,
		type PreferenceRow,
		type PreferenceVerdict
	} from './visibleAttributes.js';
	import { personalizedSearch, type AttributePreference } from '#lib/stores/preferencesStore.js';
	import AttributeIcon from '#lib/ui/AttributeIcon.svelte';
	import { getAddAction } from './addAction.js';
	import OverallScore from './OverallScore.svelte';
	import IconMdiChevronDown from '@iconify-svelte/mdi/chevron-down';
	import IconMdiChevronRight from '@iconify-svelte/mdi/chevron-right';
	import IconMdiClose from '@iconify-svelte/mdi/close';
	import IconMdiCheck from '@iconify-svelte/mdi/check';
	import IconMdiHelp from '@iconify-svelte/mdi/help';
	import IconMdiAlertCircleOutline from '@iconify-svelte/mdi/alert-circle-outline';
	import IconMdiInformationOutline from '@iconify-svelte/mdi/information-outline';
	import IconMdiTuneVariant from '@iconify-svelte/mdi/tune-variant';
	import type { ProductGroupedAttributes } from './types';

	type Props = {
		groups: ProductGroupedAttributes[];
		defaultPreferences: AttributePreference[];
		panels: KnowledgePanels;
		code: string;
		canEdit: boolean;
	};

	const { groups, defaultPreferences, panels, code, canEdit }: Props = $props();

	const MATCH_STATUS_LABELS = $derived({
		very_good_match: $_('product.score.match_status.very_good_match', {
			default: 'Very good match'
		}),
		good_match: $_('product.score.match_status.good_match', { default: 'Good match' }),
		poor_match: $_('product.score.match_status.poor_match', { default: 'Poor match' }),
		may_not_match: $_('product.score.match_status.may_not_match', { default: 'May not match' }),
		does_not_match: $_('product.score.match_status.does_not_match', { default: 'Does not match' }),
		unknown_match: $_('product.score.match_status.unknown_match', { default: 'Unknown match' })
	});
	let scoringGroups = $derived(groups as ProductAttributeForScoringGroup[]);
	let hasPreferences = $derived($personalizedSearch.userPreferences.length > 0);
	let preferences = $derived(
		hasPreferences ? $personalizedSearch.userPreferences : defaultPreferences
	);
	let scoreData = $derived(calculateScore(scoringGroups, preferences));
	let scoreUnavailable = $derived(scoreData.matchStatus === 'unknown_match');

	let rows = $derived(getPreferenceRows(groups, preferences));
	let matchingCount = $derived(
		[...rows.mandatory, ...rows.other].filter((row) => row.verdict === 'match').length
	);
	let scoringDefaults = $derived(getScoringDefaults(groups, defaultPreferences));
	let showMatching = $state(false);

	type Row = PreferenceRow<ProductGroupedAttributes['attributes'][number]>;
	const VERDICT_STYLES: Record<PreferenceVerdict, string> = {
		no_match: 'text-[color-mix(in_oklab,var(--color-error)_55%,var(--color-base-content))]',
		may_not_match: 'text-[color-mix(in_oklab,var(--color-warning)_55%,var(--color-base-content))]',
		unknown: 'text-[color-mix(in_oklab,var(--color-info)_55%,var(--color-base-content))]',
		match: 'text-[color-mix(in_oklab,var(--color-success)_55%,var(--color-base-content))]'
	};
</script>

{#snippet preferenceGroup(title: string, groupRows: Row[])}
	{const shown = $derived(
		showMatching ? groupRows : groupRows.filter((row) => row.verdict !== 'match')
	)}
	{#if shown.length > 0}
		<section class="mt-3 rounded-box bg-base-100 px-3 pt-2 pb-1">
			<h3 class="text-sm font-semibold">{title}</h3>
			<ul class="divide-y divide-base-content/10">
				{#each shown as { attribute, verdict } (attribute.id)}
					{const addAction = $derived(canEdit ? getAddAction(attribute, panels, code) : undefined)}
					<li class="flex items-center gap-3 py-2">
						<AttributeIcon
							id={attribute.id}
							fallback={attribute.icon_url}
							class={['h-8 w-8', VERDICT_STYLES[verdict]]}
						/>
						<div class="min-w-0 flex-1">
							<p class="text-sm font-medium">{attribute.title ?? attribute.name}</p>
							{#if addAction}
								<a href={addAction.href} class="mt-0.5 block text-xs font-semibold text-secondary">
									{$_(`product.knowledge_panels.action.${addAction.action}`, {
										default: addAction.action
									})}&nbsp;›
								</a>
							{/if}
						</div>
						<span
							class={[
								'flex shrink-0 items-center gap-1 text-xs font-semibold',
								VERDICT_STYLES[verdict]
							]}
						>
							{#if verdict === 'no_match'}
								<IconMdiClose class="h-4 w-4" aria-hidden="true" />
								{$_('product.score.no_match', { default: 'No match' })}
							{:else if verdict === 'may_not_match'}
								<IconMdiAlertCircleOutline class="h-4 w-4" aria-hidden="true" />
								{MATCH_STATUS_LABELS.may_not_match}
							{:else if verdict === 'unknown'}
								<IconMdiHelp class="h-4 w-4" aria-hidden="true" />
								{$_('product.score.unknown', { default: 'Unknown' })}
							{:else}
								<IconMdiCheck class="h-4 w-4" aria-hidden="true" />
								{$_('product.score.match', { default: 'Match' })}
							{/if}
						</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

<OverallScore
	score={scoreUnavailable ? null : scoreData.score}
	matches={scoreData.matchStatus !== 'does_not_match'}
	eyebrow={hasPreferences
		? $_('product.score.your_preferences', { default: 'Your preferences' })
		: undefined}
	title={hasPreferences
		? MATCH_STATUS_LABELS[scoreData.matchStatus]
		: scoreUnavailable
			? $_('product.score.unavailable', { default: 'Score unavailable' })
			: $_('product.score.overall', { default: 'Overall score' })}
	subtitle={hasPreferences
		? undefined
		: scoreUnavailable
			? $_('product.score.information_incomplete', { default: 'Information incomplete' })
			: $_('product.score.default_preferences', { default: 'Default preferences' })}
	linkLabel={hasPreferences
		? $_('product.score.edit_preferences', { default: 'Edit your preferences' })
		: undefined}
	href={resolve('/settings')}
>
	{#snippet action()}
		{#if !hasPreferences}
			<a
				href={resolve('/settings')}
				class="flex basis-full items-center gap-3 rounded-box bg-secondary/15 p-2 sm:basis-auto"
			>
				<span
					class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-base-100 text-secondary dark:bg-secondary dark:text-secondary-content"
				>
					<IconMdiTuneVariant class="h-5 w-5" aria-hidden="true" />
				</span>
				<span class="flex flex-1 flex-col text-sm leading-tight font-semibold">
					{$_('product.score.make_it_relevant', { default: 'Make it relevant to you' })}
					<span class="text-secondary">
						{$_('product.score.set_preferences', { default: 'Set your preferences' })}
					</span>
				</span>
				<IconMdiChevronRight class="h-5 w-5 text-secondary" aria-hidden="true" />
			</a>
		{/if}
	{/snippet}
	{#if hasPreferences}
		{#if rows.mandatory.length + rows.other.length > 0}
			<div>
				{@render preferenceGroup(
					$_('preferences.options.mandatory', { default: 'Mandatory' }),
					rows.mandatory
				)}
				{@render preferenceGroup(
					$_('product.score.other_preferences', { default: 'Other preferences' }),
					rows.other
				)}
				{#if matchingCount > 0}
					<button
						type="button"
						class="btn mt-1 w-full btn-ghost btn-sm"
						aria-expanded={showMatching}
						onclick={() => (showMatching = !showMatching)}
					>
						{showMatching
							? $_('product.score.show_less', { default: 'Show less' })
							: $_('product.score.show_more_matching', {
									default:
										'{count, plural, one {Show # more that matches} other {Show # more that match}}',
									values: { count: matchingCount }
								})}
					</button>
				{/if}
			</div>
		{/if}
	{:else}
		<details class="group mt-3 border-t border-base-content/15 pt-3">
			<summary class="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold">
				<IconMdiInformationOutline class="h-5 w-5 shrink-0 text-secondary" aria-hidden="true" />
				<span class="flex-1">
					{$_('product.score.how_it_works', { default: 'How this score works' })}
				</span>
				<IconMdiChevronDown class="h-5 w-5 group-open:rotate-180" aria-hidden="true" />
			</summary>
			<p class="mt-2 text-sm font-semibold">
				{$_('product.score.based_on_defaults', { default: 'Based on default preferences' })}
			</p>
			<p class="text-sm text-base-content/70">
				{$_('product.score.based_on_defaults_body', {
					default:
						'This score uses the product information available and the default preferences settings.'
				})}
			</p>
			<ul class="mt-2 grid gap-1">
				{#each scoringDefaults as preference (preference.name)}
					<li class="flex items-center gap-3 rounded-field bg-base-100 px-3 py-1.5 text-sm">
						{#if preference.icon}
							<img src={preference.icon} alt="" class="h-6 w-6 shrink-0 object-contain" />
						{/if}
						<span class="flex-1">{preference.name}</span>
						<span
							class={[
								'badge badge-sm badge-secondary',
								preference.value !== 'very_important' && 'badge-outline'
							]}
						>
							{$_(`preferences.options.${preference.value}`, { default: preference.value })}
						</span>
					</li>
				{/each}
			</ul>
		</details>
	{/if}
</OverallScore>
