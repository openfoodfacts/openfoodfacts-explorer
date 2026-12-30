<script lang="ts">
	import { createPricesApi, isConfigured as isPriceConfigured } from '#lib/api/prices.js';
	import {
		createFolksonomyApi,
		isConfigured as isFolksonomyConfigured
	} from '#lib/api/folksonomy.js';
	import { _ } from '#lib/i18n/index.js';
	import { page } from '$app/state';
	import { parseUrlLocation } from '#lib/url-location.js';
	import { preferences } from '#lib/settings.js';

	import KnowledgePanelsComp from '#lib/knowledgepanels/Panels.svelte';
	import ExternalPanels from '#lib/knowledgepanels/ExternalPanels.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Metadata from '#lib/Metadata.svelte';
	import JsonLd from '#lib/JsonLd.svelte';

	import ProductAttributes from './ProductAttributes.svelte';
	import ScoreTiles from './ScoreTiles.svelte';
	import Folksonomy from './Folksonomy.svelte';
	import DataSources from './DataSources.svelte';

	import ProductHeader from './ProductHeader.svelte';
	import RevisionBanner from './RevisionBanner.svelte';
	import BarcodeInfo from '#lib/ui/BarcodeInfo.svelte';
	import Prices from './Prices.svelte';

	import type { PageProps } from './$types';
	import { userInfo } from '#lib/stores/user.js';
	import { userAuthTokens } from '#lib/stores/auth.js';
	import { getWebsiteCtx } from '#lib/stores/website.js';

	import Sidebar, { type SidebarSectionBase } from '#lib/ui/Sidebar.svelte';
	import IconMdiInformation from '@iconify-svelte/mdi/information';
	import IconMdiNutrition from '@iconify-svelte/mdi/nutrition';
	import IconMdiLeaf from '@iconify-svelte/mdi/leaf';
	import IconMdiHeartPulse from '@iconify-svelte/mdi/heart-pulse';
	import IconMdiFormatListChecks from '@iconify-svelte/mdi/format-list-checks';
	import IconMdiFoodApple from '@iconify-svelte/mdi/food-apple';
	import IconMdiFlag from '@iconify-svelte/mdi/flag';
	import IconMdiHelpCircleOutline from '@iconify-svelte/mdi/help-circle-outline';
	import IconMdiFormatListBulleted from '@iconify-svelte/mdi/format-list-bulleted';
	import IconMdiTagMultiple from '@iconify-svelte/mdi/tag-multiple';
	import IconMdiBarcode from '@iconify-svelte/mdi/barcode';
	import IconMdiDatabase from '@iconify-svelte/mdi/database';
	import IconMdiLabel from '@iconify-svelte/mdi/label';
	import IconMdiWarning from '@iconify-svelte/mdi/warning';

	import type { Product } from '@openfoodfacts/openfoodfacts-nodejs';
	import type { KnowledgePanels } from '#lib/api/knowledgepanels.js';
	import ScrollToTop from '#lib/ui/ScrollToTop.svelte';
	import { onMount } from 'svelte';
	import { getShortcutCtx } from '#lib/stores/shortcuts.js';
	import type { ProductGroupedAttributes } from './types';
	import { personalizedSearch, type AttributePreference } from '#lib/stores/preferencesStore.js';
	import { loadDefaultPreferences } from '#lib/defaultPreferences.js';
	import { PRODUCT_URL } from '#lib/const.js';
	import { toWebsiteFlavor } from '#lib/flavor.js';
	import { resolve } from '#lib/paths.js';
	import { goto } from '#lib/navigation.js';
	import { trackOffEvent } from '#lib/analytics.js';
	import { browser } from '$app/env';
	import { isNutritionMissing } from '#lib/utils/nutritionFacts.js';
	import {
		getExternalKnowledgePanelRequests,
		type ExternalKnowledgePanelBatch
	} from '#lib/api/externalSources.js';
	import { addHistoryPanel, createProductsApi, getProductHistoryPanels } from '#lib/api/product.js';

	let { data }: PageProps = $props();
	let { state: productState } = $derived(data);

	type UiProduct = Product & {
		code: string;
		created_t: number;
		creator: string;
		last_modified_t: number;
		last_editor: string;

		knowledge_panels: KnowledgePanels;
		image_front_small_url?: string;
		image_front_url?: string;
		image_ingredients_url?: string;
		image_nutrition_url?: string;
		taxonomies?: string[];
	};

	// TODO: Remove the casts once the external types are fixed
	let product = $derived(productState.product as UiProduct);
	let isOldRev = $derived(data.rev != null && product.rev !== data.latestRev);

	const productDescription = $derived(
		$_('product.description', {
			default: 'Product page for {productName} on Open Food Facts Explorer',
			values: { productName: product.product_name }
		})
	);
	const productStructuredData = $derived({
		name: product.product_name || undefined,
		image: product.image_front_url || product.image_front_small_url || undefined,
		description: productDescription,
		gtin: product.code || undefined,
		brand: product.brands ? { '@type': 'Brand', name: product.brands } : undefined
	});

	async function loadPrices(code: string) {
		const api = createPricesApi(fetch);
		const first = await api.getPrices({ product_code: code });
		if (first.error || !first.data) throw new Error('Failed to load prices');
		const prices = [...first.data.items.flat()];
		for (let page = 2; page <= first.data.pages; page++) {
			const result = await api.getPrices({ product_code: code, page });
			if (result.error || !result.data) throw new Error('Failed to load prices');
			prices.push(...result.data.items.flat());
		}
		return prices;
	}

	async function loadFolksonomy(code: string) {
		const api = createFolksonomyApi(fetch);
		const [tags, keys] = await Promise.all([api.getProductTags(code), api.getKeys()]);
		if (tags.error || keys.error || !tags.data || !keys.data) {
			throw new Error('Failed to load folksonomy');
		}
		return { tags: tags.data, keys: keys.data };
	}

	let pricesPromise = $derived(
		browser && product.code && isPriceConfigured() ? loadPrices(product.code) : null
	);
	let folksonomyPromise = $derived(
		browser && product.code && isFolksonomyConfigured() ? loadFolksonomy(product.code) : null
	);

	let externalKnowledgePanelBatchPromise = $state<Promise<ExternalKnowledgePanelBatch> | null>(
		null
	);
	$effect(() => {
		if (!browser || !product.code) {
			externalKnowledgePanelBatchPromise = null;
			return;
		}

		const requestContext = {
			code: product.code,
			lc: data.lc,
			cc: parseUrlLocation(page.url.pathname)?.country ?? 'world',
			productType: product.product_type,
			categories: product.categories_tags ?? []
		};
		let cancelled = false;
		const request = getExternalKnowledgePanelRequests(window.fetch.bind(window), requestContext);
		externalKnowledgePanelBatchPromise = request;

		request.then(
			({ requests }) => {
				if (cancelled) return;
				if (requests.length === 0) externalKnowledgePanelBatchPromise = null;
			},
			() => {}
		);

		return () => {
			cancelled = true;
		};
	});

	// Product history needs the login token, which the server-side page load does not have
	let history = $state<{ code: string; panels: KnowledgePanels } | null>(null);
	let loggedIn = $derived($userAuthTokens != null);
	$effect(() => {
		history = null;
		const code = product.code;
		if (!browser || !loggedIn || !code) return;
		const abortController = new AbortController();
		const abortingFetch: typeof fetch = (input, init) =>
			fetch(input, { ...init, signal: abortController.signal });
		getProductHistoryPanels(abortingFetch, code, data.lc).then((panels) => {
			if (!abortController.signal.aborted) history = { code, panels };
		});
		return () => abortController.abort();
	});
	// Until the effect above reruns, `history` can still hold the previous product's history
	let panels = $derived(
		history && history.code === product.code
			? addHistoryPanel(product.knowledge_panels, history.panels)
			: product.knowledge_panels
	);

	let hasExternalKnowledgePanelsSection = $derived(
		browser && product.code != null && externalKnowledgePanelBatchPromise != null
	);

	let isNutritionMissingForProduct = $derived(
		Boolean(product.code) &&
			$userInfo != null &&
			product.product_type === 'food' &&
			!product.no_nutrition_data &&
			isNutritionMissing(product)
	);

	let hasNutrientInsight = $state(false);
	let noInsightAvailable = $state(false);
	let isNutrientFinished = $state(false);
	let hasNutrientSubmitted = $state(false);
	let lastProductCode = $state<string | null>(null);

	$effect(() => {
		if (product.code !== lastProductCode) {
			lastProductCode = product.code ?? null;
			hasNutrientInsight = false;
			noInsightAvailable = false;
			isNutrientFinished = false;
			hasNutrientSubmitted = false;
		}
	});

	function handleNutrientState(event: Event) {
		const customEvent = event as CustomEvent<{ state: string }>;
		const state = customEvent.detail?.state;

		if (state === 'has-data') {
			hasNutrientInsight = true;
			noInsightAvailable = false;
		} else if (state === 'no-data') {
			hasNutrientInsight = false;
			noInsightAvailable = true;
		} else if (state === 'FINISHED') {
			isNutrientFinished = true;
			hasNutrientInsight = false;
		}
	}

	function handleNutrientSubmit() {
		hasNutrientSubmitted = true;
	}

	function nutrientExtractionAction(node: HTMLElement) {
		node.addEventListener('nutrient-state', handleNutrientState);
		node.addEventListener('submit', handleNutrientSubmit);

		let formObserver: MutationObserver | null = null;
		let destroyed = false;

		function applyStyleFix() {
			if (destroyed) return;
			const shadow = node.shadowRoot;
			if (shadow) {
				if (!shadow.querySelector('#nutrient-image-sticky-fix')) {
					const style = document.createElement('style');
					style.id = 'nutrient-image-sticky-fix';
					style.textContent = `
						.image-wrapper {
							position: relative !important;
							top: auto !important;
						}
					`;
					shadow.appendChild(style);
				}

				const formElem = shadow.querySelector('robotoff-nutrient-extraction-form');
				const formShadow = formElem?.shadowRoot;
				if (formShadow && !formShadow.querySelector('#nutrient-grid-2x2-fix')) {
					const formStyle = document.createElement('style');
					formStyle.id = 'nutrient-grid-2x2-fix';
					formStyle.textContent = `
						form,
						.serving-size-selection {
							max-width: 46rem !important;
							width: 100% !important;
						}

						.nutrient-rows {
							display: grid !important;
							grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
							gap: 1rem 1.5rem !important;
						}

						.toggle-nutrient-button-wrapper button {
							height: 2.5rem !important;
							width: 2.5rem !important;
							padding: 0 !important;
							display: inline-flex !important;
							align-items: center !important;
							justify-content: center !important;
							border-radius: 9999px !important;
							box-sizing: border-box !important;
						}

						.toggle-nutrient-button-wrapper eye-visible-icon,
						.toggle-nutrient-button-wrapper eye-invisible-icon {
							display: flex !important;
							align-items: center !important;
							justify-content: center !important;
							transform: scale(0.85);
						}

						.alert.success.with-icons {
							padding: 0.35rem 0.75rem !important;
							font-size: 0.85rem !important;
							border-radius: 0.5rem !important;
						}

						.alert.success.with-icons suggestion-icon,
						.alert.success.with-icons add-icon {
							transform: scale(0.85);
						}

						@media (max-width: 640px) {
							.nutrient-rows {
								grid-template-columns: 1fr !important;
							}
						}
					`;
					formShadow.appendChild(formStyle);

					if (!formObserver) {
						formObserver = new MutationObserver(applyStyleFix);
						formObserver.observe(formShadow, { childList: true });
					}
				}
			}
		}

		applyStyleFix();
		const observer = new MutationObserver(applyStyleFix);
		if (node.shadowRoot) {
			observer.observe(node.shadowRoot, { childList: true, subtree: true });
		}
		if (typeof customElements !== 'undefined') {
			customElements.whenDefined('robotoff-nutrient-extraction').then(() => {
				if (destroyed) return;
				applyStyleFix();
				if (node.shadowRoot) {
					observer.observe(node.shadowRoot, { childList: true, subtree: true });
				}
			});
			customElements.whenDefined('robotoff-nutrient-extraction-form').then(() => {
				if (destroyed) return;
				applyStyleFix();
			});
		}

		return {
			destroy() {
				destroyed = true;
				node.removeEventListener('nutrient-state', handleNutrientState);
				node.removeEventListener('submit', handleNutrientSubmit);
				observer.disconnect();
				formObserver?.disconnect();
			}
		};
	}

	let websiteCtx = getWebsiteCtx();
	$effect(() => {
		// Update website context based on product type
		if ($websiteCtx.forcedFlavor == null && product.product_type) {
			const productFlavor = toWebsiteFlavor(product.product_type);
			if ($websiteCtx.flavor !== productFlavor) {
				websiteCtx.update((ctx) => ({ ...ctx, flavor: productFlavor }));
			}
		}
	});

	let useWCFolksonomyEditor = $state(false);

	let sidebarHidden = $state(!($preferences.productSidebarVisible ?? true));
	let sidebar = $state<ReturnType<typeof Sidebar>>();
	let barcodeInfo = $state<ReturnType<typeof BarcodeInfo>>();

	const activeSections = $derived.by(() => {
		const rawList: (SidebarSectionBase | false | undefined | null)[] = [
			{
				id: 'overview',
				label: $_('product.sections.product', { default: 'Product' }),
				icon: IconMdiInformation
			},
			{
				id: 'attributes',
				label: $_('product.sections.attributes', { default: 'Attributes' }),
				icon: IconMdiNutrition
			},
			product.knowledge_panels?.ingredients_card && {
				id: 'ingredients_card',
				label: $_('product.sections.ingredients', { default: 'Ingredients' }),
				icon: IconMdiFormatListChecks
			},
			product.knowledge_panels?.nutrition_card && {
				id: 'nutrition_card',
				label: $_('product.sections.nutrition', { default: 'Nutrition' }),
				icon: IconMdiFoodApple
			},
			product.knowledge_panels?.health_card && {
				id: 'health_card',
				label: $_('product.sections.health_card', { default: 'Health' }),
				icon: IconMdiHeartPulse
			},
			product.knowledge_panels?.environment_card && {
				id: 'environment_card',
				label: $_('product.sections.environment', { default: 'Environment' }),
				icon: IconMdiLeaf
			},
			product.knowledge_panels?.product_card && {
				id: 'product_card',
				label: $_('product.sections.product_information', { default: 'Product information' }),
				icon: IconMdiFormatListBulleted
			},
			product.knowledge_panels?.report_problem_card && {
				id: 'report_problem_card',
				label: $_('product.sections.report_problem', { default: 'Report a Problem' }),
				icon: IconMdiFlag
			},
			panels.contribution_card && {
				id: 'contribution_card',
				label: $_('product.sections.contribution', { default: 'Contribution' }),
				icon: IconMdiHelpCircleOutline
			},
			hasNutrientInsight && {
				id: 'nutrient-extraction',
				label: $_('product.sections.nutrient_extraction', { default: 'Extract nutrition' }),
				icon: IconMdiNutrition
			},
			hasExternalKnowledgePanelsSection && {
				id: 'external-sources',
				label: $_('product.sections.external_sources', { default: 'External sources' }),
				icon: IconMdiDatabase
			},
			isPriceConfigured() &&
				product.code != null &&
				product.code !== '' && {
					id: 'prices',
					label: $_('product.sections.prices', { default: 'Prices' }),
					icon: IconMdiTagMultiple
				},
			product.code != null && {
				id: 'barcode-info',
				label: $_('product.sections.barcode_info', { default: 'Barcode information' }),
				icon: IconMdiBarcode
			},
			{
				id: 'data-sources',
				label: $_('product.sections.data_sources', { default: 'Data Sources' }),
				icon: IconMdiDatabase
			},
			isFolksonomyConfigured() && {
				id: 'folksonomy',
				label: $_('product.sections.folksonomy', { default: 'Folksonomy' }),
				icon: IconMdiLabel
			}
		];
		return rawList
			.filter((item): item is SidebarSectionBase => !!item)
			.map((section) => ({
				...section,
				onClick: () => sidebar?.scrollToSection(section.id)
			}));
	});

	const shortcutCtx = getShortcutCtx();

	onMount(() => {
		shortcutCtx.set('Shift+B', {
			description: $_('product.shortcuts.show_barcode', { default: 'Show/hide barcode tools' }),
			action: () => barcodeInfo?.togglePowerUserDetails()
		});

		shortcutCtx.set('A', {
			description: $_('product.shortcuts.api_page'),
			action: () => {
				if (product.code) {
					window.open(PRODUCT_URL(product.code), '_blank');
				}
			}
		});

		return () => {
			shortcutCtx.delete('A');
			shortcutCtx.delete('Shift+B');
		};
	});

	$effect(() => {
		// FIXME: Enable editing shortcuts for other Open Facts product types.
		if (product.product_type && product.product_type !== 'food') return;
		if (isOldRev) return;
		shortcutCtx.set('E', {
			description: $_('product.shortcuts.edit_same_window'),
			action: () => {
				if (product.code) {
					goto(resolve('/products/[barcode]/edit', { barcode: product.code }));
				}
			}
		});

		shortcutCtx.set('Shift+E', {
			description: $_('product.shortcuts.edit_new_window'),
			action: () => {
				if (product.code) {
					window.open(resolve('/products/[barcode]/edit', { barcode: product.code }), '_blank');
				}
			}
		});
		return () => {
			shortcutCtx.delete('E');
			shortcutCtx.delete('Shift+E');
		};
	});

	// Only this preference affects the attributes API request. Other preference
	// changes should update the score without reloading the product attributes.
	let unwantedIngredients = $derived.by(() => {
		const preference = $personalizedSearch.userPreferences.find(
			(item) => item.attributeId === 'attribute_unwanted_ingredients_tags'
		);
		if (!preference) return undefined;
		return preference.type === 'tags' ? preference.value.join(',') : preference.value;
	});
	let attributeProductCode = $derived(product.code);

	async function getProductAttributes(
		code: string,
		unwanted: string | undefined,
		rev: number | undefined
	): Promise<ProductGroupedAttributes[]> {
		const offApi = createProductsApi(fetch);
		const searchParams: Record<string, unknown> = { fields: ['attribute_groups_en'] };
		if (unwanted !== undefined) searchParams.attribute_unwanted_ingredients_tags = unwanted;
		if (rev !== undefined) searchParams.rev = rev;

		const { data: prodData, error } = await offApi.apiv3.getProductV3(code, { ...searchParams });

		if (error) {
			console.error('Error fetching product attributes:', error);
			return [];
		} else if (prodData == null || prodData.status === 'failure') {
			console.warn('Product not found for code:', code);
			return [];
		} else if (prodData.product == null) {
			console.warn('Product data is null for code:', code);
			return [];
		}

		return prodData.product.attribute_groups_en as unknown as ProductGroupedAttributes[];
	}

	let productAttributes = $derived.by(() => {
		if (attributeProductCode && browser) {
			return getProductAttributes(attributeProductCode, unwantedIngredients, data.rev);
		}
		return new Promise<ProductGroupedAttributes[]>(() => {});
	});

	let hasSavedPreferences = $derived($personalizedSearch.userPreferences.length > 0);
	let defaultPreferences = $derived.by(() => {
		if (!browser) return new Promise<AttributePreference[]>(() => {});
		return hasSavedPreferences ? Promise.resolve([]) : loadDefaultPreferences(fetch);
	});
	let scoreAttributes = $derived(Promise.all([productAttributes, defaultPreferences]));

	$effect(() => {
		const expectedValue = !sidebarHidden;
		if ($preferences.productSidebarVisible !== expectedValue) {
			$preferences.productSidebarVisible = expectedValue;
		}
	});
</script>

<Metadata
	canonicalUrl={data.canonicalUrl}
	alternates={data.alternates}
	title={$_('product.title', {
		default: '{productName}',
		values: { productName: product.product_name }
	})}
	description={$_('product.description', {
		default: 'Product page for {productName} on Open Food Facts Explorer',
		values: { productName: product.product_name }
	})}
	imageUrl={product.image_front_small_url ?? product.image_front_url ?? undefined}
/>

<JsonLd type="Product" data={productStructuredData} />

<div>
	<div
		class={[
			'relative mt-8 w-full pb-[4.5rem] transition-all duration-300 lg:grid lg:gap-8',
			sidebarHidden ? 'lg:grid-cols-1' : 'lg:grid-cols-[auto_1fr]'
		]}
	>
		<Sidebar
			bind:this={sidebar}
			sections={activeSections}
			bind:hidden={sidebarHidden}
			collapsible={true}
			headerActionLabel={$_('product.sidebar.hide', { default: 'Hide Sidebar' })}
			onHeaderAction={() => (sidebarHidden = true)}
		/>

		<div class="flex w-full min-w-0 flex-col gap-4 space-y-4">
			<div id="overview" class="flex flex-col gap-4">
				{#if isOldRev}
					<RevisionBanner
						code={product.code}
						rev={product.rev}
						latestRev={data.latestRev}
						editor={product.last_editor ?? product.last_modified_by}
						modifiedT={product.last_modified_t}
					/>
				{/if}
				<ProductHeader
					{product}
					lc={data.lc}
					{score}
					{tiles}
					oldRevision={isOldRev}
					rev={data.rev}
				/>
			</div>

			<div>
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
				<robotoff-contribution-message
					product-code={product.code}
					is-logged-in={$userInfo != null}
					onclick={() => trackOffEvent('feature', 'nutrisight_opened')}
				></robotoff-contribution-message>
			</div>

			<div id="knowledge-panels-container">
				<KnowledgePanelsComp
					{panels}
					code={product.code}
					roots={['root']}
					summary={sidebarHidden}
				/>
			</div>

			{#if isNutrientFinished && hasNutrientSubmitted}
				<div class="alert alert-success shadow-sm" role="alert" aria-live="polite">
					<IconMdiNutrition class="h-6 w-6 shrink-0" />
					<span>
						{$_('product.nutrient_extraction.success', {
							default: 'Thank you for contributing! The nutritional information has been submitted.'
						})}
					</span>
				</div>
			{:else if !isNutrientFinished && isNutritionMissingForProduct && product.code}
				{#key product.code}
					<div id="nutrient-extraction" class:hidden={noInsightAvailable}>
						{#if !noInsightAvailable}
							<Card>
								<robotoff-nutrient-extraction
									product-code={product.code}
									use:nutrientExtractionAction
								></robotoff-nutrient-extraction>
							</Card>
						{/if}
					</div>
				{/key}
			{/if}

			{#if hasExternalKnowledgePanelsSection}
				<div id="external-sources">
					{#await externalKnowledgePanelBatchPromise}
						<div class="flex items-center justify-center py-8">
							<span class="loading loading-lg loading-spinner"></span>
							<span class="ml-2">
								{$_('product.external_sources.loading', {
									default: 'Loading external sources…'
								})}
							</span>
						</div>
					{:then batch}
						{#if batch != null && batch.requests.length > 0}
							<ExternalPanels requests={batch.requests} />
						{/if}
					{:catch}
						<div class="alert alert-warning">
							<IconMdiWarning class="h-6 w-6 shrink-0" />
							<span>
								{$_('product.external_sources.error', {
									default: 'External sources could not be loaded.'
								})}
							</span>
						</div>
					{/await}
				</div>
			{/if}

			<!--
			If we use a single if here then the #prices id might not exist in
			the DOM when prices are not configured, so the sidebar would need
			to handle this case properly. For now we use two ifs.
			-->
			{#if isPriceConfigured() && product.code}
				<div id="prices">
					{#if pricesPromise}
						{#await pricesPromise}
							<div class="flex items-center justify-center py-8" role="status">
								<span class="loading loading-lg loading-spinner"></span>
								<span class="ml-2">
									{$_('product.prices.loading', { default: 'Loading prices…' })}
								</span>
							</div>
						{:then prices}
							<Prices {prices} barcode={product.code} />
						{:catch}
							<div class="alert alert-warning" role="alert">
								{$_('product.prices.error', { default: 'Prices could not be loaded.' })}
							</div>
						{/await}
					{/if}
				</div>
			{/if}

			{#if product.code}
				<div id="barcode-info">
					<BarcodeInfo bind:this={barcodeInfo} {product} />
				</div>
			{/if}

			<div id="data-sources">
				<DataSources
					{product}
					{panels}
					barcode={product.code}
					canEdit={!isOldRev && (!product.product_type || product.product_type === 'food')}
				/>
			</div>

			{#if isFolksonomyConfigured()}
				<div id="folksonomy">
					<Card>
						<label class="label">
							<input class="toggle" type="checkbox" bind:checked={useWCFolksonomyEditor} />
							{$_('product.folksonomy.use_wc_editor')}
						</label>

						{#if useWCFolksonomyEditor}
							<!-- TODO: This solution is far from optimal. Embedding tokens into the DOM is a security risk -->
							<folksonomy-editor
								page-type="edit"
								product-code={product.code}
								auth-token={$userAuthTokens?.access_token ?? ''}
							></folksonomy-editor>
						{:else}
							<h1 class="my-4 text-4xl font-bold">{$_('product.folksonomy.title_beta')}</h1>

							<div class="my-4 prose text-justify">
								<p>
									{$_('product.folksonomy.intro_before')}
									<strong>{$_('product.folksonomy.intro_emphasis')}</strong>
									{$_('product.folksonomy.intro_after')}
									<a href={resolve('folksonomy')}>{$_('product.folksonomy.link_properties')}</a>
									{$_('product.folksonomy.link_middle')}
									<a href="https://wiki.openfoodfacts.org/Folksonomy/Property">
										{$_('product.folksonomy.link_docs')}
									</a>.
								</p>
								<p>{$_('product.folksonomy.warning')}</p>
								<p>
									{$_('product.folksonomy.footer_before')}
									<a href="https://wiki.openfoodfacts.org/Folksonomy_Engine">
										{$_('product.folksonomy.footer_link')}
									</a>
									{$_('product.folksonomy.footer_after')}
								</p>
							</div>

							{#if folksonomyPromise}
								{#await folksonomyPromise}
									<div class="flex items-center justify-center py-8" role="status">
										<span class="loading loading-lg loading-spinner"></span>
										<span class="ml-2">
											{$_('product.folksonomy.loading', { default: 'Loading properties…' })}
										</span>
									</div>
								{:then folksonomy}
									<Folksonomy
										tags={folksonomy.tags}
										keys={folksonomy.keys}
										barcode={product.code}
									/>
								{:catch}
									<div class="alert alert-warning" role="alert">
										{$_('product.folksonomy.error', { default: 'Properties could not be loaded.' })}
									</div>
								{/await}
							{/if}
						{/if}
					</Card>
				</div>
			{/if}
		</div>
	</div>
</div>

{#snippet score()}
	{#await scoreAttributes}
		<div class="flex items-center justify-center py-8">
			<span class="loading loading-lg loading-spinner"></span>
			<span class="ml-2">{$_('product.loading_attributes')}</span>
		</div>
	{:then [attributes, defaults]}
		{#if attributes != null}
			<ProductAttributes groups={attributes} defaultPreferences={defaults} />
		{:else}
			<div class="alert alert-warning">
				<IconMdiWarning class="h-6 w-6 shrink-0" />
				<div>
					<h3 class="font-bold">{$_('product.attributes_error_title')}</h3>
					<p>{$_('product.attributes_error_body')}</p>
				</div>
			</div>
		{/if}
	{:catch}
		<div class="alert alert-warning" role="alert">
			<IconMdiWarning class="h-6 w-6 shrink-0" />
			<div>
				<h3 class="font-bold">
					{$_('product.attributes_error_title', {
						default: 'Unable to load personalized attributes'
					})}
				</h3>
				<p>
					{$_('product.attributes_error_body', {
						default:
							'There was an error while loading the personalized attributes. Please try again later.'
					})}
				</p>
			</div>
		</div>
	{/await}
{/snippet}

{#snippet tiles()}
	{#await productAttributes then attributes}
		{#if attributes != null}
			<ScoreTiles groups={attributes} {panels} code={product.code} />
		{/if}
	{/await}
{/snippet}

<ScrollToTop />
