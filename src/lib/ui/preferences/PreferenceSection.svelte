<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import {
		getPreference,
		personalizedSearch,
		type AttributeGroup,
		type AttributeParameters,
		type UserPreference
	} from '#lib/stores/preferencesStore.js';
	import AttributeIcon from '#lib/ui/AttributeIcon.svelte';
	import Tags from '#lib/ui/inputs/Tags.svelte';

	type Props = {
		group: AttributeGroup;
		open?: boolean;
		onChange: (preference: UserPreference) => void;
		onToggle?: (open: boolean) => void;
	};

	let { group, open = true, onChange, onToggle }: Props = $props();

	let { name: groupName, id: groupId, attributes = [], warning: warningText } = $derived(group);

	function preferenceValue<T>(type: string, attributeId: string): T | undefined {
		const userPreference = getPreference($personalizedSearch.userPreferences, groupId, attributeId);
		if (!userPreference) {
			return undefined;
		} else if (userPreference?.type !== type) {
			console.warn(
				`Preference with groupId=${groupId} and attributeId=${attributeId} has unexpected type: ${userPreference.type}`
			);
			return undefined;
		}
		return userPreference.value as T;
	}

	const attributePreferenceValue = (attributeId: string): string | undefined =>
		preferenceValue<string>('attribute', attributeId);

	const tagsPreferenceValue = (attributeId: string): string[] =>
		preferenceValue<string[]>('tags', attributeId) ?? [];
</script>

{#snippet showParams(params: AttributeParameters)}
	{#if params.type === 'tags'}
		<Tags
			tags={tagsPreferenceValue(params.id)}
			onChange={(tags) => {
				onChange({
					type: 'tags',
					tagtype: params.tagtype,
					groupId: groupId,
					attributeId: params.id,
					value: tags
				});
			}}
		/>
	{:else}
		<!-- Fallback for unknown parameter types -->
		<div class="text-sm text-red-500">Unknown parameter type: {params.type}</div>
	{/if}
{/snippet}

<div class="collapse-arrow collapse rounded-box bg-base-200">
	<input
		type="checkbox"
		checked={open}
		aria-label={groupName || groupId}
		onchange={(e) => onToggle?.(e.currentTarget.checked)}
	/>
	<div class="collapse-title text-lg font-medium">
		{groupName || groupId || 'Unnamed Group'}
	</div>
	<div class="collapse-content space-y-4">
		{#if warningText}
			<div
				class="mb-4 rounded-lg border border-orange-300 bg-orange-100 p-3 dark:border-orange-700 dark:bg-orange-900/30"
			>
				<p class="text-sm text-orange-800 dark:text-orange-200">
					{warningText}
				</p>
			</div>
		{/if}

		{#each attributes as attribute (attribute.id)}
			<div class="flex items-start gap-3 p-2">
				<!-- Icon -->
				<div class="mt-1 shrink-0">
					<AttributeIcon
						id={attribute.id}
						fallback={attribute.icon_url}
						class="h-8 w-8 text-[color-mix(in_oklab,var(--color-success)_55%,var(--color-base-content))] md:h-10 md:w-10"
					/>
				</div>

				<!-- Label and Options -->
				<div class="flex-1">
					<h4 class="mb-2 text-sm font-medium text-base-content">
						{attribute.setting_name || attribute.name || attribute.id || 'Unknown'}
					</h4>
					<div class="flex flex-wrap gap-4">
						<!-- If it has `parameters`, use them first, otherwise fall back to `values -->
						{#if attribute.parameters}
							{#each attribute.parameters as param (param.id)}
								{@render showParams(param)}
							{/each}
						{/if}
						{#if attribute.values}
							{const selectedValue = $derived(attributePreferenceValue(attribute.id))}
							{#each attribute.values as value (value)}
								<label class="flex cursor-pointer items-center gap-2">
									<input
										type="radio"
										name={`${groupId}.${attribute.id}`}
										{value}
										class="radio radio-sm radio-primary"
										checked={selectedValue === value}
										onchange={() =>
											onChange({
												groupId: groupId,
												attributeId: attribute.id,
												type: 'attribute',
												value
											})}
									/>
									<span class="text-sm text-base-content/80">
										{$_(`preferences.options.${value}`) || value}
									</span>
								</label>
							{/each}
						{/if}
					</div>
					{#if attribute.description}
						<p class="mt-1 text-xs text-base-content/60">{attribute.description}</p>
					{/if}
				</div>
			</div>
		{/each}
	</div>
</div>
