<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		defaultUnit,
		NUTRITION_COLUMNS,
		unitOptions,
		type NutritionColumn,
		type NutritionForm
	} from '#lib/api.js';

	type Props = {
		id: string;
		label: string;
		/** Unit suggested by the nutrient catalogue, used until the user picks one */
		catalogUnit?: string;
		nutrition: NutritionForm;
		columnLabels: Record<NutritionColumn, string>;
		/** Highlights the per 100 g input, which is the one the checks look at */
		inputClass?: string;
		/** Warnings and help shown next to the label */
		hints?: Snippet;
	};

	let {
		id,
		label,
		catalogUnit,
		nutrition = $bindable(),
		columnLabels,
		inputClass = '',
		hints
	}: Props = $props();

	/** Set when the nutrient can only be expressed in one unit, which may be none */
	let fixedUnit = $derived.by(() => {
		const units = unitOptions(id, catalogUnit);
		return units.length === 1 ? units[0] : undefined;
	});

	function unitOf(column: NutritionColumn) {
		return fixedUnit ?? nutrition[column][id]?.unit ?? defaultUnit(id, catalogUnit);
	}

	function update(column: NutritionColumn, change: { value_string?: string; unit?: string }) {
		const value_string = nutrition[column][id]?.value_string ?? '';
		nutrition[column][id] = { value_string, unit: unitOf(column), ...change };
	}
</script>

<div>
	<div class="flex items-center gap-1 text-sm">
		<span>{label}</span>
		{@render hints?.()}
	</div>
	<div class="grid auto-cols-fr grid-flow-col gap-2">
		{#each NUTRITION_COLUMNS.filter((column) => nutrition.shown[column]) as column (column)}
			{const name = $derived(`${label}, ${columnLabels[column]}`)}
			<label class={['input w-full', column === 'hundred' && inputClass]}>
				<input
					id={column === 'serving' ? `${id}-serving-input` : `${id}-input`}
					class="w-full min-w-0 grow"
					type="number"
					aria-label={name}
					value={nutrition[column][id]?.value_string ?? ''}
					oninput={(e) => update(column, { value_string: e.currentTarget.value })}
					step="any"
					min="0"
				/>
				<span class="label">
					{#if fixedUnit != null}
						{fixedUnit}
					{:else}
						<select
							class="w-12"
							aria-label={`${name}: unit`}
							value={unitOf(column)}
							onchange={(e) => update(column, { unit: e.currentTarget.value })}
						>
							{#each unitOptions(id, catalogUnit, nutrition[column][id]?.unit) as unit (unit)}
								<option value={unit}>{unit}</option>
							{/each}
						</select>
					{/if}
				</span>
			</label>
		{/each}
	</div>
</div>
