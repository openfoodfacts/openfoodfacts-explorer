<script lang="ts">
	import type { Product } from '@openfoodfacts/openfoodfacts-nodejs';

	import type { ProductAttributeForScoringGroup, ProductReduced } from '#lib/api.js';
	import type { ScoreData } from '#lib/scoring.js';
	import { personalizeSearchResults, type ProductWithAttributes } from '#lib/productScoring.js';
	import { personalizedSearch, type UserPreference } from '#lib/stores/preferencesStore.js';
	import { loadDefaultPreferences } from '#lib/defaultPreferences.js';
	import { preferences } from '#lib/settings.js';
	import { getPermissionsCtx } from '#lib/stores/user.js';
	import { canUseBulkActions } from '#lib/bulkActions.js';

	import WcProductCard from './WcProductCard.svelte';
	import BulkActionsBar from './bulk/BulkActionsBar.svelte';
	import BulkSelectCheckbox from './bulk/BulkSelectCheckbox.svelte';

	type AnyProduct = Product | ProductReduced;

	type ProductWithScore = {
		product: AnyProduct;
		scoreData: ScoreData;
	};

	type Props = {
		products: AnyProduct[];
		attributes?: Record<string, ProductAttributeForScoringGroup[]>;
		sortByScore?: boolean;
	};
	let { products, attributes, sortByScore }: Props = $props();

	const permissions = getPermissionsCtx();
	const bulkEnabled = $derived(canUseBulkActions(permissions, $preferences));

	const UNKNOWN_SCORE_DATA: ScoreData = {
		score: 0,
		matchStatus: 'unknown_match',
		totalWeights: 0,
		totalWeightedScore: 0
	};

	// Score with the server defaults until the user saves preferences, like the product page.
	// null until loaded, so an empty list from the server doesn't trigger another load.
	let defaultPreferences = $state<UserPreference[] | null>(null);
	let hasSavedPreferences = $derived($personalizedSearch.userPreferences.length > 0);
	$effect(() => {
		if (!sortByScore || hasSavedPreferences || defaultPreferences !== null) return;
		loadDefaultPreferences(fetch)
			.then((prefs) => (defaultPreferences = prefs))
			.catch((error) => console.error('Failed to load default preferences:', error));
	});
	let scoringPreferences = $derived(
		hasSavedPreferences ? $personalizedSearch.userPreferences : (defaultPreferences ?? [])
	);

	let sortedProducts: ProductWithScore[] = $derived.by(() => {
		if (!sortByScore || !attributes) {
			return products.map((p) => ({ product: p, scoreData: UNKNOWN_SCORE_DATA }));
		}

		const productsWithAttributes: ProductWithAttributes<AnyProduct>[] = products.map((product) => ({
			product,
			attributes: attributes[product.code] ?? []
		}));

		const personalizedSearchResults = personalizeSearchResults(
			productsWithAttributes,
			scoringPreferences,
			sortByScore
		);

		return personalizedSearchResults.map(({ product, scoreData }) => ({
			product: product.product,
			scoreData
		}));
	});
</script>

<!-- One element, so that the toolbar stays above the grid whatever the parent's layout is -->
<div class={bulkEnabled ? 'w-full' : 'contents'}>
	{#if bulkEnabled}
		<div class="mb-4">
			<BulkActionsBar
				products={sortedProducts.map(({ product }) => ({
					code: product.code,
					name: product.product_name
				}))}
			/>
		</div>
	{/if}

	<div class="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-2 xl:grid-cols-3">
		{#each sortedProducts as { product, scoreData } (product.code)}
			{#if bulkEnabled}
				<div class="relative">
					<WcProductCard {product} personalScore={sortByScore ? scoreData : undefined} />
					<BulkSelectCheckbox code={product.code} name={product.product_name} />
				</div>
			{:else}
				<WcProductCard {product} personalScore={sortByScore ? scoreData : undefined} />
			{/if}
		{/each}
	</div>
</div>
