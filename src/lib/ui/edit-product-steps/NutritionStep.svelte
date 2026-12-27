<script lang="ts">
	import InfoTooltip from '../InfoTooltip.svelte';
	import InputAutocomplete from '../InputAutocomplete.svelte';
	import { _, locale } from '#lib/i18n/index.js';
	import { getLanguageName } from '#lib/languages.js';
	import {
		getNutrients,
		getMissingNutrientOptions,
		getSelectableNutrients,
		NUTRIENTS,
		NUTRITION_COLUMNS,
		type NutrientOption,
		type NutrientKey,
		type NutritionForm,
		type Product,
		type Nutriments
	} from '#lib/api.js';
	import { preferences } from '#lib/settings.js';
	import { page } from '$app/state';
	import { parseUrlLocation } from '#lib/url-location.js';
	import { getPermissionsCtx } from '#lib/stores/user.js';

	import IconMdiNutrition from '@iconify-svelte/mdi/nutrition';
	import IconMdiHelpCircleOutline from '@iconify-svelte/mdi/help-circle-outline';
	import IconMdiClose from '@iconify-svelte/mdi/close';
	import IconMdiInformation from '@iconify-svelte/mdi/information';
	import IconMdiAlert from '@iconify-svelte/mdi/alert';
	import IconMdiAlertCircle from '@iconify-svelte/mdi/alert-circle';
	import IconMdiSwapHorizontal from '@iconify-svelte/mdi/swap-horizontal';
	import IconMdiDeleteSweep from '@iconify-svelte/mdi/delete-sweep';

	import ImageButton from '../ImageButton.svelte';
	import NutrientRow from './NutrientRow.svelte';
	import {
		getServingSizeValidationResult,
		getNutritionIssues,
		type Issue,
		type IssueSeverity
	} from './nutrition';

	import { getShortcutCtx } from '#lib/stores/shortcuts.js';
	import { onMount } from 'svelte';
	import { focusEditField } from '#lib/utils/fieldFocus.js';

	type Props = {
		product: Product;
		units: string[];
		getNutritionImage: (language: string) => string | null;
		nutrition: NutritionForm;
		editMode?: boolean;
	};

	let {
		product = $bindable(),
		units,
		getNutritionImage,
		nutrition = $bindable(),
		editMode = false
	}: Props = $props();

	const IGNORE_NUTRIENTS: NutrientKey[] = ['energy-kj', 'energy-kcal', 'energy'];
	const DEFAULT_SHOWN: NutrientKey[] = [
		'fat',
		'saturated-fat',
		'carbohydrates',
		'sugars',
		'proteins',
		'fiber',
		'salt',
		'sodium'
	];
	const EMPTY_NUTRIENT_TOOLTIPS: Record<string, string> = {
		fiber: 'product.edit.tooltips.empty_fiber'
	};
	const FALLBACK_NUTRIENTS: NutrientOption[] = [
		...NUTRIENTS.map((id) => ({
			id,
			name: id,
			unit: id === 'energy-kcal' ? 'kcal' : id.startsWith('energy') ? 'kJ' : 'g'
		})),
		{ id: 'added-sugars', name: 'Added sugars', unit: 'g' },
		{ id: 'calcium', name: 'Calcium', unit: 'mg' },
		{
			id: 'carbohydrates-total',
			name: 'Total carbohydrates (includes fiber)',
			unit: 'g'
		},
		{ id: 'cholesterol', name: 'Cholesterol', unit: 'mg' },
		{ id: 'iron', name: 'Iron', unit: 'mg' },
		{ id: 'potassium', name: 'Potassium', unit: 'mg' },
		{ id: 'trans-fat', name: 'Trans fat', unit: 'g' },
		{ id: 'vitamin-d', name: 'Vitamin D', unit: 'µg' }
	];
	const DEFAULT_NUTRIENT_IDS = new Set<string>([...DEFAULT_SHOWN, ...IGNORE_NUTRIENTS]);
	/** Translation keys that are not named after the nutrient id */
	const NUTRIENT_LABEL_KEYS: Record<string, string> = { fiber: 'fibers' };

	let showInfo = $state(false);
	function toggleInfo() {
		showInfo = !showInfo;
	}

	const permissions = getPermissionsCtx();

	let nutrientCatalog = $state<NutrientOption[]>(FALLBACK_NUTRIENTS);
	let additionalNutrients = $state<string[]>([]);
	let nutrientLoadFailed = $state(false);
	let nutrientPickerOpen = $state(false);

	let columns = $derived(NUTRITION_COLUMNS.filter((column) => nutrition.shown[column]));

	/** Every nutrient declared in either column, with its unit */
	function declaredNutrients(): Partial<Nutriments> {
		const fields = [...Object.entries(nutrition.hundred), ...Object.entries(nutrition.serving)];
		return Object.fromEntries(
			fields.flatMap(([id, field]) => [
				[id, field.value_string],
				[`${id}_unit`, field.unit]
			])
		) as Partial<Nutriments>;
	}

	let columnLabels = $derived({
		hundred:
			nutrition.hundredBasis === '100ml'
				? $_('product.edit.per_100ml', { default: 'Per 100 ml' })
				: $_('product.edit.per_100g', { default: 'Per 100 g' }),
		serving: $_('product.edit.per_serving', { default: 'Per serving' })
	});

	function addPersistedNutrientsToFallbackCatalog() {
		nutrientCatalog = [
			...nutrientCatalog,
			...getMissingNutrientOptions(declaredNutrients(), nutrientCatalog)
		];
	}

	function syncExistingNutrients() {
		const existingNutrients = nutrientCatalog
			.filter((nutrient) => !DEFAULT_NUTRIENT_IDS.has(nutrient.id))
			.filter((nutrient) => hasNutrientValue(nutrient.id))
			.map((nutrient) => nutrient.id);

		additionalNutrients = [...new Set([...additionalNutrients, ...existingNutrients])];
	}

	addPersistedNutrientsToFallbackCatalog();
	syncExistingNutrients();

	$effect(() => {
		const currentLocale = $locale ?? 'en';
		const country = parseUrlLocation(page.url.pathname)?.country ?? 'world';
		let cancelled = false;

		getNutrients(fetch, currentLocale, country)
			.then((nutrients) => {
				if (cancelled) return;
				nutrientCatalog = nutrients;
				nutrientLoadFailed = false;
				syncExistingNutrients();
			})
			.catch((error) => {
				if (cancelled) return;
				console.error('Failed to load nutrients', error);
				nutrientLoadFailed = true;
			});

		return () => {
			cancelled = true;
		};
	});

	let nutrientById = $derived(new Map(nutrientCatalog.map((nutrient) => [nutrient.id, nutrient])));

	let canAddNutrients = $derived(
		getSelectableNutrients(nutrientCatalog, DEFAULT_NUTRIENT_IDS, additionalNutrients)
	);

	// Shape the nutrient catalog for the shared searchable picker:
	// `label` is the translated name; `name` and `id` keep raw matching working.
	let nutrientPickerItems = $derived(
		canAddNutrients.map((nutrient) => ({
			id: nutrient.id,
			label: nutrientName(nutrient),
			name: nutrient.name
		}))
	);

	function nutrientName(nutrient: NutrientOption) {
		return $_(`product.edit.nutrient.${NUTRIENT_LABEL_KEYS[nutrient.id] ?? nutrient.id}`, {
			default: nutrient.name
		});
	}

	function hasNutrientValue(id: string): boolean {
		return NUTRITION_COLUMNS.some((column) => (nutrition[column][id]?.value_string ?? '') !== '');
	}

	function addNutrient(id: string) {
		if (!id || additionalNutrients.includes(id)) return;

		additionalNutrients = [...additionalNutrients, id];
	}

	function removeNutrient(id: string) {
		additionalNutrients = additionalNutrients.filter((nutrient) => nutrient !== id);
	}

	function switchKjAndKcal() {
		for (const column of columns) {
			const values = nutrition[column];
			const kj = values['energy-kj']?.value_string ?? '';
			const kcal = values['energy-kcal']?.value_string ?? '';

			values['energy-kj'] = { value_string: kcal, unit: 'kJ' };
			values['energy-kcal'] = { value_string: kj, unit: 'kcal' };
		}
	}

	function handleServingSize(event: Event) {
		const input = event.currentTarget as HTMLInputElement;

		product = {
			...product,
			serving_size: input.value
		};
	}

	function handleNoNutritionData(event: Event) {
		const input = event.currentTarget as HTMLInputElement;

		product = {
			...product,
			no_nutrition_data: input.checked
		};
	}

	const bySeverity = (a: Issue, b: Issue) => {
		if (a.severity === b.severity) return 0;
		if (a.severity === 'error') return -1;
		return 1;
	};

	const INPUT_CLASS_BY_SEVERITY: Record<IssueSeverity, string> = {
		error: 'input-error',
		warning: 'input-warning'
	};
	const SEVERITY_PRECEDENCE: IssueSeverity[] = ['error', 'warning'];
	const SERVING_SIZE_VALIDATION_ISSUES = {
		'missing-number': {
			severity: 'error',
			title: 'product.edit.serving_size_issues.missing_number.title',
			desc: 'product.edit.serving_size_issues.missing_number.desc'
		},
		'missing-unit': {
			severity: 'error',
			title: 'product.edit.serving_size_issues.missing_unit.title',
			desc: 'product.edit.serving_size_issues.missing_unit.desc'
		},
		'unknown-unit': {
			severity: 'warning',
			title: 'product.edit.serving_size_issues.unknown_unit.title',
			desc: 'product.edit.serving_size_issues.unknown_unit.desc'
		}
	} as const;

	function inputClassForSeverity(severity: IssueSeverity | undefined): string {
		return severity == null ? '' : INPUT_CLASS_BY_SEVERITY[severity];
	}

	function highestSeverity(issues: Issue[]): IssueSeverity | undefined {
		for (const severity of SEVERITY_PRECEDENCE) {
			if (issues.some((issue) => issue.severity === severity)) {
				return severity;
			}
		}

		return undefined;
	}

	let servingSizeExamples = $derived($_('product.edit.serving_size_examples'));
	let servingSizeValidationResult = $derived(
		getServingSizeValidationResult(product.serving_size, units)
	);
	let servingSizeIssue = $derived.by((): Issue | null => {
		if (servingSizeValidationResult === 'valid') {
			return null;
		}

		const validationIssue = SERVING_SIZE_VALIDATION_ISSUES[servingSizeValidationResult];

		return {
			severity: validationIssue.severity,
			field: 'serving_size',
			title: $_(validationIssue.title),
			desc: $_(validationIssue.desc, { values: { examples: servingSizeExamples } })
		};
	});
	let servingSizePlaceholder = $derived(
		$_('product.edit.serving_size_placeholder', {
			values: { examples: servingSizeExamples }
		})
	);
	// The checks look at the per 100 column, never at the per serving one
	let nutritionIssues = $derived(getNutritionIssues(nutrition.hundred, nutrition.hundredBasis));

	let issuesByField = $derived((keys: string | string[]) => {
		const keysArray = Array.isArray(keys) ? keys : [keys];

		return nutritionIssues
			.filter((r) => r.field && keysArray.includes(r.field))
			.toSorted(bySeverity);
	});
	let servingSizeInputClass = $derived(inputClassForSeverity(servingSizeIssue?.severity));
	let fieldInputClasses = $derived((field: string | string[]) =>
		inputClassForSeverity(highestSeverity(issuesByField(field)))
	);

	function wipeAllNutrientValues() {
		for (const column of NUTRITION_COLUMNS) {
			const fields = Object.values(nutrition[column]);
			// Only shown columns are saved
			if (fields.some((field) => field.value_string !== '')) nutrition.shown[column] = true;
			for (const field of fields) field.value_string = '';
		}
		additionalNutrients = [];
	}

	const shortcutCtx = getShortcutCtx();
	onMount(() => {
		shortcutCtx.set('Shift+N', {
			description: $_('product.shortcuts.edit_product_energy'),
			action: () => focusEditField('#energy-kj-input')
		});
		shortcutCtx.set('Shift+F', {
			description: $_('product.shortcuts.edit_product_fibers'),
			action: () => focusEditField('#fiber-input')
		});

		return () => {
			shortcutCtx.delete('Shift+N');
			shortcutCtx.delete('Shift+F');
		};
	});
</script>

{#snippet issueTooltip(issue: Issue, extraClass: string = '')}
	{const isError = $derived(issue.severity === 'error')}
	{const Icon = $derived(isError ? IconMdiAlertCircle : IconMdiAlert)}
	{const iconColorClass = $derived(isError ? 'text-error' : 'text-warning')}
	<div
		class={['tooltip cursor-default', isError ? 'tooltip-error' : 'tooltip-warning', extraClass]}
		data-tip={issue.title}
	>
		<Icon class={[iconColorClass, 'ml-1 h-4 w-4 text-lg sm:ml-2 sm:h-5 sm:w-5']} />
	</div>
{/snippet}

{#snippet issueAlert(issue: Issue)}
	{const isError = $derived(issue.severity === 'error')}
	{const Icon = $derived(isError ? IconMdiAlertCircle : IconMdiAlert)}
	{const alertColorClass = $derived(isError ? 'alert-error' : 'alert-warning')}
	<div class={[alertColorClass, 'mt-4 alert']}>
		<Icon class="h-5 w-5" />
		<div>
			<p class="text-sm font-bold sm:text-base">{issue.title}</p>
			{#if issue.desc}
				<p class="mt-2 text-sm sm:text-base">{issue.desc}</p>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet nutrientRow(id: string, label: string, issueField: string)}
	{const issue = $derived(issuesByField(issueField)[0])}
	<NutrientRow
		{id}
		{label}
		bind:nutrition
		{columnLabels}
		catalogUnit={nutrientById.get(id)?.unit}
		inputClass={fieldInputClasses(issueField)}
	>
		{#snippet hints()}
			{#if EMPTY_NUTRIENT_TOOLTIPS[id] && !hasNutrientValue(id)}
				<InfoTooltip text={$_(EMPTY_NUTRIENT_TOOLTIPS[id])} />
			{/if}
			{#if issue}
				{@render issueTooltip(issue)}
			{/if}
		{/snippet}
	</NutrientRow>
{/snippet}

{#if !editMode}
	<h2
		class="mb-6 items-center justify-center gap-2 text-center text-base font-bold text-primary md:text-lg lg:text-xl xl:text-2xl"
	>
		<IconMdiNutrition class="mr-1 h-6 w-6 align-middle" />
		{$_('product.edit.sections.nutrition')}
		<button type="button" class="ml-2 align-middle" aria-label="Info" onclick={toggleInfo}>
			<IconMdiHelpCircleOutline
				class="ml-4 h-6 w-6 text-primary hover:cursor-pointer hover:text-primary/70"
			/>
		</button>
	</h2>
	{#if showInfo}
		<div
			class="relative mb-4 flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-primary-content shadow-sm"
		>
			<button
				type="button"
				class="absolute top-2 right-2 m-2 rounded p-1 hover:bg-primary/10"
				aria-label="Close"
				onclick={toggleInfo}
			>
				<IconMdiClose class="h-5 w-5 text-primary" />
			</button>
			<IconMdiInformation class="mt-0.5 h-6 w-6 flex-shrink-0 text-primary" />
			<span class="p-6 text-sm text-base-content/80 sm:text-base">
				{$_('product.edit.info.nutrition')}
			</span>
		</div>
	{/if}
{/if}
<div class="gap-4 max-md:flex max-md:flex-col-reverse lg:grid lg:grid-cols-2">
	<div>
		<div class="space-y-4">
			<div>
				<label class="label">
					<input
						type="checkbox"
						class="checkbox"
						checked={product.no_nutrition_data ?? false}
						onchange={handleNoNutritionData}
					/>
					<span>
						{$_('product.edit.no_nutrition_data')}
					</span>
				</label>
			</div>

			{#if !product.no_nutrition_data}
				<div>
					<label>
						<span class="label mb-2 flex items-center gap-2 leading-0">
							{$_('product.edit.serving_size')}
							<InfoTooltip text={$_('product.edit.tooltips.serving_size')} />
							{#if servingSizeIssue}
								{@render issueTooltip(servingSizeIssue)}
							{/if}
						</span>
						<input
							id="serving-size-input"
							type="text"
							class={['input-bordered input w-full text-sm sm:text-base', servingSizeInputClass]}
							value={product.serving_size ?? ''}
							oninput={handleServingSize}
							placeholder={servingSizePlaceholder}
						/>
					</label>
					{#if servingSizeIssue}
						{@render issueAlert(servingSizeIssue)}
					{/if}
				</div>
			{/if}
		</div>

		{#if !product.no_nutrition_data}
			<div class="divider">
				<span class="text-sm font-medium opacity-60">
					{$_('product.edit.nutritional_values')}
				</span>
			</div>

			{#if permissions.isModerator && !$preferences.hideModeratorTools}
				<div class="mb-4 flex items-center gap-2">
					<button type="button" class="btn btn-error btn-sm" onclick={wipeAllNutrientValues}>
						<IconMdiDeleteSweep class="h-4 w-4" />
						{$_('product.edit.remove_all_nutrient_values')}
					</button>
					<span class="badge badge-outline badge-sm badge-info">
						{$_('product.edit.moderator_only')}
					</span>
				</div>
			{/if}

			<div class="mb-4 flex flex-wrap gap-4">
				{#each NUTRITION_COLUMNS as column (column)}
					<label class="label">
						<input type="checkbox" class="checkbox" bind:checked={nutrition.shown[column]} />
						<span>{columnLabels[column]}</span>
					</label>
				{/each}
				{#if nutrition.shown.hundred && !nutrition.basisFixed}
					<select
						class="select w-auto select-sm"
						aria-label={$_('product.edit.hundred_basis', { default: 'Reference quantity' })}
						bind:value={nutrition.hundredBasis}
					>
						<option value="100g">{$_('product.edit.per_100g', { default: 'Per 100 g' })}</option>
						<option value="100ml">{$_('product.edit.per_100ml', { default: 'Per 100 ml' })}</option>
					</select>
				{/if}
			</div>

			<div class="grid auto-cols-fr grid-flow-col gap-2 text-sm font-semibold" aria-hidden="true">
				{#each columns as column (column)}
					<span>{columnLabels[column]}</span>
				{/each}
			</div>

			<!-- Energy -->
			<fieldset class="fieldset">
				<legend class="fieldset-legend">{$_('product.edit.energy')}</legend>
				{@render nutrientRow('energy-kj', $_('product.edit.si_kilojoules'), 'energy')}
				{@render nutrientRow('energy-kcal', $_('product.edit.si_kilocalories'), 'energy')}
				<button type="button" class="btn w-fit btn-ghost btn-sm" onclick={switchKjAndKcal}>
					<IconMdiSwapHorizontal class="h-5 w-5 rotate-90" aria-hidden="true" />
					{$_('product.edit.swap_energy_units', { default: 'Swap units' })}
				</button>
			</fieldset>
			<fieldset class="fieldset">
				<legend class="fieldset-legend">
					{$_('product.edit.macronutrients', { default: 'Macro-nutrients' })}
				</legend>
				{#each DEFAULT_SHOWN as nutrient (nutrient)}
					{const labelKey = $derived(NUTRIENT_LABEL_KEYS[nutrient] ?? nutrient)}
					{@render nutrientRow(nutrient, $_(`product.edit.nutrient.${labelKey}`), nutrient)}
				{/each}
			</fieldset>

			<fieldset class="fieldset grid-cols-1">
				<legend class="fieldset-legend">
					{$_('product.edit.other_nutrients', { default: 'Others' })}
				</legend>
				{#each additionalNutrients as nutrient (nutrient)}
					{const details = $derived(nutrientById.get(nutrient))}
					<div class="flex items-end gap-2">
						<div class="grow">
							{@render nutrientRow(nutrient, details ? nutrientName(details) : nutrient, nutrient)}
						</div>
						<button
							type="button"
							class="btn btn-square shrink-0 btn-error disabled:border-base-300 disabled:bg-base-300 disabled:text-base-content/60"
							aria-label={$_('product.edit.remove_nutrient', { default: 'Remove nutrient' })}
							title={$_('product.edit.remove_nutrient', { default: 'Remove nutrient' })}
							disabled={hasNutrientValue(nutrient)}
							onclick={() => removeNutrient(nutrient)}
						>
							<IconMdiClose class="h-5 w-5" aria-hidden="true" />
						</button>
					</div>
				{/each}

				{#if canAddNutrients.length > 0}
					<div
						class="collapse-arrow collapse rounded-lg border-2 border-base-300 bg-base-300 dark:bg-base-200"
					>
						<input
							type="checkbox"
							bind:checked={nutrientPickerOpen}
							aria-label={$_('product.edit.add_nutrient', { default: 'Add nutrient' })}
						/>
						<div class="collapse-title text-sm font-semibold sm:text-base">
							{$_('product.edit.add_nutrient', { default: 'Add nutrient' })}
						</div>
						<div class="collapse-content">
							<InputAutocomplete
								items={nutrientPickerItems}
								searchKeys={['label', 'name', 'id']}
								placeholder={$_('product.edit.search_nutrients', {
									default: 'Search nutrients'
								})}
								emptyText={$_('product.edit.no_nutrients_found', {
									default: 'No nutrients found'
								})}
								inline
								onselect={(item) => addNutrient(item.id)}
								onEscape={() => (nutrientPickerOpen = false)}
							/>
						</div>
					</div>
				{/if}
				{#if nutrientLoadFailed}
					<p class="text-sm text-base-content/70">
						{$_('product.edit.nutrients_load_failed', {
							default: 'The complete nutrient list could not be loaded.'
						})}
					</p>
				{/if}
			</fieldset>

			{#if nutritionIssues.length > 0}
				<div class="divider"></div>
				<h3 class="text-lg font-bold">{$_('product.edit.nutrition_issues')}</h3>
				<p class="text-sm text-base-content/80">
					{$_('product.edit.nutrition_issues_description')}
				</p>
				{#each nutritionIssues.toSorted(bySeverity) as result (result.title)}
					{@render issueAlert(result)}
				{/each}
			{/if}
		{:else}
			<div class="alert alert-info">
				<IconMdiInformation class="h-5 w-5" />
				<span class="text-sm sm:text-base">{$_('product.edit.no_nutrition_specified')}</span>
			</div>
		{/if}
	</div>
	<div class="tabs tabs-box mb-4 bg-base-100">
		{#each Object.keys(product.languages_codes ?? {}) as code (code)}
			{const nutritionImage = $derived(getNutritionImage(code))}
			<input
				type="radio"
				name="nutrition_image_tabs"
				class="tab text-xs sm:text-sm"
				aria-label={getLanguageName(code)}
				checked={code === product.lang}
			/>
			<div class="tab-content p-6">
				{#if nutritionImage == null}
					<p class="mb-4 alert text-sm alert-warning sm:text-base">
						{$_('product.edit.no_nutrition_image', {
							values: { language: getLanguageName(code) }
						})}
					</p>
				{:else}
					<div class="sticky top-4">
						<ImageButton
							src={nutritionImage ?? undefined}
							alt={`Nutrition facts for ${getLanguageName(code)}`}
							productCode={product.code}
						/>
					</div>
				{/if}
			</div>
		{/each}
		{#if Object.keys(product.languages_codes ?? {}).length === 0}
			<div class="alert text-sm alert-warning sm:text-base">
				{$_('product.edit.no_languages_found')}
			</div>
		{/if}
	</div>
</div>
