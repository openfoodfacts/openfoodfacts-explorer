<script lang="ts">
	import {
		calculatorItems,
		isCalculatorOpen,
		updateItemQuantity,
		removeItem,
		clearCalculator,
		toggleCalculator,
		totalNutrition,
		missingNutrientKeys,
		NUTRIENT_KEYS,
		NUTRIENT_LABELS,
		type CalculatorItem,
		type NutrientKey
	} from '#lib/stores/calculatorStore.js';
	import { onMount } from 'svelte';
	import { _ } from '#lib/i18n/index.js';

	import IconMdiClose from '@iconify-svelte/mdi/close';
	import IconMdiMinus from '@iconify-svelte/mdi/minus';
	import IconMdiPlus from '@iconify-svelte/mdi/plus';
	import IconMdiDelete from '@iconify-svelte/mdi/delete';

	const NUTRIENT_UNITS: Record<NutrientKey, string> = {
		calories: 'kcal',
		proteins: 'g',
		carbohydrates: 'g',
		fat: 'g',
		sugars: 'g',
		salt: 'g'
	};

	onMount(() => {
		calculatorItems.update((items) => [...items]);
	});

	let partialNutrients = $derived(
		NUTRIENT_KEYS.filter((key) => $totalNutrition.missingCounts[key] > 0)
	);

	function formatTotal(key: NutrientKey): string {
		const value = $totalNutrition.values[key];
		if (value == null) return $_('calculator.no_data', { default: 'N/A' });
		return `${value.toFixed(1)} ${NUTRIENT_UNITS[key]}`;
	}

	function totalHint(key: NutrientKey): string {
		const known = $totalNutrition.knownCounts[key];
		return $_('calculator.total_hint', {
			values: { known, total: $calculatorItems.length, nutrient: NUTRIENT_LABELS[key] },
			default: `${known} of ${$calculatorItems.length} products have ${NUTRIENT_LABELS[key]} data`
		});
	}

	function itemMissingLabel(item: CalculatorItem): string {
		const missing = missingNutrientKeys(item.nutriments);
		if (missing.length === NUTRIENT_KEYS.length) {
			return $_('calculator.item_no_nutrition', { default: 'No nutrition facts' });
		}
		return `${$_('calculator.item_missing_nutrition', { default: 'Missing' })}: ${missing
			.map((key) => NUTRIENT_LABELS[key])
			.join(', ')}`;
	}
</script>

{#if $isCalculatorOpen}
	<div
		class="calculator-panel fixed top-20 right-4 z-50 w-96 max-w-full rounded-lg bg-base-100 p-4 shadow-lg"
	>
		<div class="mb-4 flex items-center justify-between">
			<h3 class="text-lg font-bold">Nutrition Calculator</h3>
			<button
				class="btn btn-circle btn-sm"
				onclick={toggleCalculator}
				aria-label="Close calculator"
			>
				<IconMdiClose class="h-5 w-5" />
			</button>
		</div>

		{#if $calculatorItems.length === 0}
			<div class="py-6 text-center">
				<p>Add products to calculate total nutrition</p>
			</div>
		{:else}
			<div class="max-h-80 overflow-y-auto">
				{#each $calculatorItems as item (item.id)}
					<div class="flex items-center justify-between border-b p-2">
						<div class="flex items-center">
							{#if item.imageUrl}
								<img
									src={item.imageUrl}
									loading="lazy"
									alt={item.name}
									class="mr-2 h-12 w-12 rounded object-cover"
								/>
							{/if}
							<div>
								<p class="font-medium">{item.name}</p>
								<p class="text-xs">{item.quantity}g</p>
								{#if missingNutrientKeys(item.nutriments).length > 0}
									<p class="text-xs text-warning">{itemMissingLabel(item)}</p>
								{/if}
							</div>
						</div>
						<div class="flex items-center">
							<button
								class="btn btn-square btn-sm"
								onclick={() => updateItemQuantity(item.id, -25)}
								aria-label="Decrease quantity"
							>
								<IconMdiMinus class="h-4 w-4" />
							</button>
							<button
								class="btn ml-1 btn-square btn-sm"
								onclick={() => updateItemQuantity(item.id, 25)}
								aria-label="Increase quantity"
							>
								<IconMdiPlus class="h-4 w-4" />
							</button>
							<button
								class="btn ml-1 btn-square btn-sm"
								onclick={() => removeItem(item.id)}
								aria-label="Remove item"
							>
								<IconMdiDelete class="h-4 w-4" />
							</button>
						</div>
					</div>
				{/each}
			</div>

			<div class="mt-4 rounded bg-base-200 p-2">
				<h4 class="mb-2 font-bold">
					{$_('calculator.total_nutrition', { default: 'Total Nutrition:' })}
				</h4>
				<div class="grid grid-cols-2 gap-2 text-sm">
					{#each NUTRIENT_KEYS as key (key)}
						<div title={totalHint(key)}>
							{NUTRIENT_LABELS[key]}: {formatTotal(
								key
							)}{#if $totalNutrition.missingCounts[key] > 0 && $totalNutrition.values[key] != null}<span
									class="text-warning"
									aria-label="partial total"
								>
									*
								</span>{/if}
						</div>
					{/each}
				</div>
				{#if partialNutrients.length > 0}
					<p class="mt-2 text-xs text-warning">
						{$_('calculator.partial_total_note', {
							default:
								'* Partial total: some products are missing these values, so the total is too low.'
						})}
					</p>
				{/if}
			</div>

			<div class="mt-4 flex justify-end">
				<button
					class="btn btn-error btn-sm"
					onclick={clearCalculator}
					aria-label={$_('calculator.clear_all_aria', {
						default: 'Clear all items from calculator'
					})}
				>
					{$_('calculator.clear_all', { default: 'Clear All' })}
				</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	.calculator-panel {
		transition: all 0.3s ease;
	}
</style>
