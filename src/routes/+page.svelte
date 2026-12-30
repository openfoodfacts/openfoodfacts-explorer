<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '#lib/paths.js';

	import { _, getLocale } from '#lib/i18n/index.js';
	import { getLanguageCode, preferences } from '#lib/settings.js';
	import { formatUrlLocation } from '#lib/url-location.js';
	import { createRobotoffApi, getBulkProductAttributes, getBulkProductCards } from '#lib/api.js';
	import { deduplicate } from '#lib/utils.js';
	import { personalizedSearch } from '#lib/stores/preferencesStore.js';
	import type { ProductAttributeForScoringGroup } from '#lib/api/product.js';

	import Logo from '#lib/ui/Logo.svelte';
	import JsonLd from '#lib/JsonLd.svelte';
	import Metadata from '#lib/Metadata.svelte';
	import ProductGrid from '#lib/ui/ProductGrid.svelte';
	import PersonalizedSearchToggle from '../lib/ui/PersonalizedSearchToggle.svelte';
	import CountUp from '#lib/ui/CountUp.svelte';

	import IconMdiCompassOutline from '@iconify-svelte/mdi/compass-outline';
	import IconMdiLightbulbOnOutline from '@iconify-svelte/mdi/lightbulb-on-outline';
	import IconMdiAccountHeartOutline from '@iconify-svelte/mdi/account-heart-outline';
	import IconMdiDatabase from '@iconify-svelte/mdi/database';
	import IconMdiAccountGroup from '@iconify-svelte/mdi/account-group';
	import IconMdiLicense from '@iconify-svelte/mdi/license';
	import { getWebsiteCtx } from '#lib/stores/website.js';
	import { WEBSITE_FLAVOR_METADATA } from '#lib/flavor.js';
	import { REDUCED_FIELDS, type ProductReduced } from '#lib/api/product.js';

	let websiteCtx = getWebsiteCtx();
	let flavorSuffix = $derived($websiteCtx.flavor === 'food' ? '' : '_' + $websiteCtx.flavor);

	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	type ReducedState = Awaited<ReturnType<typeof getProducts>>[number];
	let products: Promise<ReducedState[]> = $state(Promise.resolve([]));

	const attributesByCode: Promise<Record<string, ProductAttributeForScoringGroup[]>> = $derived.by(
		async () => getAttributes(await products)
	);

	import chocoBarIcon from '#lib/assets/chocolate-bar.svg';
	import cheeseIcon from '#lib/assets/cheese.svg';
	import butterIcon from '#lib/assets/butter.svg';
	import eggIcon from '#lib/assets/egg-01.svg';
	import pastaIcon from '#lib/assets/pasta.svg';

	const heroIcons = [chocoBarIcon, cheeseIcon, butterIcon, eggIcon, pastaIcon];

	let selectedHeroIcons = $state<string[]>([]);

	const INSIGHT_COUNT = 12;
	const SKELETON_COUNT = 6;
	async function getProducts() {
		const flavor = $websiteCtx.flavor;
		const catalog = WEBSITE_FLAVOR_METADATA[flavor];

		const publicFetch: typeof window.fetch = (input, init) =>
			fetch(input, { ...init, credentials: 'omit' });

		async function getFallbackProducts(): Promise<ProductReduced[]> {
			if (flavor === 'food') {
				return [];
			}

			try {
				const apiUrl = new URL('/api/v2/search', catalog.apiBaseUrl);

				apiUrl.searchParams.set('states_tags', 'en:to-be-completed');
				apiUrl.searchParams.set('page_size', String(INSIGHT_COUNT));
				apiUrl.searchParams.set('fields', REDUCED_FIELDS.join(','));

				const response = await publicFetch(apiUrl.toString());

				if (!response.ok) {
					throw new Error('Fallback API request failed');
				}

				const result = await response.json();

				const products = ((result.products ?? []) as ProductReduced[]).filter(
					(product) => typeof product.code === 'string'
				);

				return deduplicate(products, (it) => it.code);
			} catch (error) {
				console.error('Fallback product request failed:', error);
				return [];
			}
		}

		try {
			const roffApi = createRobotoffApi(fetch);

			const { data: robotoffData } = await roffApi.insights({
				count: INSIGHT_COUNT,
				server_type: catalog.reportFlavor
			});

			const insights = robotoffData?.insights ?? [];

			const insightBarcodes = [...new Set(insights.map((insight) => insight.barcode.toString()))];

			if (insightBarcodes.length === 0) {
				return getFallbackProducts();
			}

			if (flavor === 'food') {
				const result = await getBulkProductCards(fetch, insightBarcodes);

				if (result.error) {
					return getFallbackProducts();
				}

				const products = result.data?.products ?? [];

				if (products.length === 0) {
					return getFallbackProducts();
				}

				return deduplicate(products, (it) => it.code);
			}

			const apiUrl = new URL('/api/v2/search', catalog.apiBaseUrl);

			apiUrl.searchParams.set('code', insightBarcodes.join(','));
			apiUrl.searchParams.set('page_size', String(insightBarcodes.length));
			apiUrl.searchParams.set('fields', REDUCED_FIELDS.join(','));

			const response = await publicFetch(apiUrl.toString());

			if (!response.ok) {
				return getFallbackProducts();
			}

			const result = await response.json();

			const products: ProductReduced[] = Array.isArray(result.products)
				? result.products.filter((product: ProductReduced) => typeof product.code === 'string')
				: [];

			if (products.length === 0) {
				return getFallbackProducts();
			}

			return deduplicate(products, (it) => it.code);
		} catch (error) {
			console.error('Robotoff request failed:', error);
			return getFallbackProducts();
		}
	}

	async function getAttributes(products: ReducedState[]) {
		if ($websiteCtx.flavor !== 'food') {
			return {};
		}

		const productCodes = products.map((p) => p.code);
		return await getBulkProductAttributes(fetch, productCodes);
	}
	function pickRandomHeroIcons() {
		const first = Math.floor(Math.random() * heroIcons.length);
		const second =
			(first + 1 + Math.floor(Math.random() * (heroIcons.length - 1))) % heroIcons.length;
		return [heroIcons[first], heroIcons[second]];
	}

	onMount(() => {
		selectedHeroIcons = pickRandomHeroIcons();

		if (window.location.pathname === '/') {
			const language = $preferences.locale
				? getLanguageCode($preferences.locale)
				: getLanguageCode(getLocale());
			const location = formatUrlLocation($preferences.country, language);
			void goto(`/${location}${window.location.search}${window.location.hash}`, {
				replace: true
			}).then(() => {
				products = getProducts();
			});
			return;
		}

		products = getProducts();
	});
</script>

<svelte:head>
	<!-- Preconnect to static assets -->
	<link rel="preconnect" href="https://images.openfoodfacts.org" crossorigin="anonymous" />
</svelte:head>

<JsonLd
	type="WebSite"
	data={{
		name: 'Open Food Facts',
		url: page.url.origin,
		potentialAction: {
			'@type': 'SearchAction',
			target: `${new URL(resolve('/search'), page.url.href).href}?q={search_term_string}`,
			'query-input': 'required name=search_term_string'
		}
	}}
/>
<JsonLd
	type="Organization"
	data={{
		name: 'Open Food Facts',
		url: page.url.origin,
		logo: 'https://static.openfoodfacts.org/images/logos/off-logo-vertical-light.svg',
		sameAs: ['https://www.facebook.com/OpenFoodFacts', 'https://x.com/OpenFoodFacts']
	}}
/>

<Metadata
	title={$_('landing.title' + flavorSuffix)}
	description={$_('landing.subtitle' + flavorSuffix)}
/>

<section
	class="relative flex min-h-120 flex-col items-center justify-center overflow-hidden px-4 pt-16 pb-12"
>
	<!-- Decorative SVG assets -->

	{#if selectedHeroIcons.length}
		<img
			src={selectedHeroIcons[0]}
			alt=""
			aria-hidden="true"
			class="decorative-svg -top-10 -left-10 w-40"
			in:fade={{ duration: 200 }}
		/>

		<img
			src={selectedHeroIcons[1]}
			alt=""
			aria-hidden="true"
			class="decorative-svg -right-10 -bottom-10 w-40"
			in:fade={{ duration: 200 }}
		/>
	{/if}

	<div
		class="flex w-full max-w-2xl flex-col items-center rounded-3xl border border-base-200/40 bg-white/90 p-6 shadow-xl backdrop-blur-md lg:p-8 dark:bg-base-300/90"
	>
		<div class="mb-4 h-14 w-full scale-100 px-4 drop-shadow-lg md:h-20 lg:scale-110 lg:px-16">
			<Logo class="h-full w-full" fetchpriority="high" />
		</div>

		<p class="mb-6 max-w-xl text-center text-lg font-medium text-base-content/80 md:text-xl">
			{$_('landing.subtitle' + flavorSuffix)}
		</p>
		<div class="flex w-full flex-wrap justify-center gap-4">
			<a
				href={resolve('explore') +
					($websiteCtx.forcedFlavor ? '?flavor=' + $websiteCtx.forcedFlavor : '')}
				class="btn flex w-full items-center gap-2 px-4 shadow-md transition-transform btn-md btn-primary hover:scale-105 sm:w-auto lg:px-6 lg:btn-lg"
			>
				<IconMdiCompassOutline class="h-5 w-5" />
				{$_('landing.explore_products')}
			</a>
			<a
				href={resolve('/static/[id]', { id: 'discover' })}
				class="btn flex w-full items-center gap-2 px-4 shadow-md transition-transform btn-md btn-secondary hover:scale-105 sm:w-auto lg:px-6 lg:btn-lg"
			>
				<IconMdiLightbulbOnOutline class="h-5 w-5" />
				{$_('landing.discover_project')}
			</a>
			<a
				href={resolve('/static/[id]', { id: 'contribute' })}
				class="btn flex w-full items-center gap-2 btn-outline px-4 shadow-md transition-transform btn-md hover:scale-105 sm:w-auto lg:px-6 lg:btn-lg"
			>
				<IconMdiAccountHeartOutline class="h-5 w-5" />
				{$_('landing.contribute')}
			</a>
		</div>
	</div>
</section>

<div class="mx-auto mt-16 grid max-w-7xl grid-cols-1 gap-6 px-4 md:grid-cols-3">
	<a
		href={resolve('explore') +
			($websiteCtx.forcedFlavor ? '?flavor=' + $websiteCtx.forcedFlavor : '')}
		class="flex flex-col items-center rounded-lg border border-secondary p-6 text-center transition outline-none hover:bg-base-200 focus:bg-base-200 focus:ring-2 focus:ring-primary"
	>
		<IconMdiDatabase class="mb-4 h-12 w-12 text-primary" />
		<h2 class="text-xl font-bold">
			{#await data.productCount}
				<span class="h-6 w-16 skeleton rounded"></span>
			{:then productCount}
				<CountUp value={productCount} />
			{:catch}
				<span class="text-base-content/70">--</span>
			{/await}
		</h2>
		<p class="text-base-content/70">{$_('landing.products_count')}</p>
	</a>
	<a
		href={resolve('/facets/[...path=facetList]', { path: 'contributors' })}
		class="flex flex-col items-center rounded-lg border border-secondary p-6 text-center transition outline-none hover:bg-base-200 focus:bg-base-200 focus:ring-2 focus:ring-primary"
	>
		<IconMdiAccountGroup class="mb-4 h-12 w-12 text-primary" />
		<h2 class="text-xl font-bold">
			{#await data.contributorCount}
				<span class="h-6 w-16 skeleton rounded"></span>
			{:then contributorCount}
				<CountUp value={contributorCount} />
			{:catch}
				<span class="text-base-content/70">--</span>
			{/await}
		</h2>
		<p class="text-base-content/70">{$_('landing.contributors_count')}</p>
	</a>
	<a
		href={resolve('/static/[id]', { id: 'data' })}
		class="flex flex-col items-center rounded-lg border border-secondary p-6 text-center transition outline-none hover:bg-base-200 focus:bg-base-200 focus:ring-2 focus:ring-primary"
	>
		<IconMdiLicense class="mb-4 h-12 w-12 text-primary" />
		<h2 class="text-xl font-bold">
			<CountUp value={100} suffix="%" />
		</h2>
		<p class="text-base-content/70">{$_('landing.open_data')}</p>
	</a>
</div>

<div class="xl:max-w-8xl container mx-auto mt-16 px-4">
	<donation-banner></donation-banner>
</div>
<div class="xl:max-w-8xl container mx-auto mt-16 px-4">
	<mobile-badges></mobile-badges>
</div>

<section class="container mx-auto mt-16 w-full max-w-7xl px-4">
	<div class="mb-6 text-center">
		<h2 class="mb-2 text-2xl font-bold text-primary">
			{$_('landing.help_improve_title' + flavorSuffix)}
		</h2>
		<p class="mx-auto max-w-3xl text-base text-base-content/70">
			{$_('landing.help_improve_desc' + flavorSuffix)}
		</p>
		<div class="mx-auto mt-4 mb-2 h-1 w-16 rounded bg-primary/30"></div>
	</div>

	<!-- Preferences Collapsible Section -->
	<div class="mx-auto mb-4 w-full max-w-2xl"><PersonalizedSearchToggle /></div>

	<div class="flex w-full">
		{#await Promise.all([products, attributesByCode])}
			<div
				class="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-2 xl:grid-cols-3"
			>
				{#each Array(SKELETON_COUNT) as _, index (index)}
					<div class="h-36 w-full skeleton rounded-lg"></div>
				{/each}
			</div>
		{:then [resolvedProducts, attributes]}
			<ProductGrid
				products={resolvedProducts}
				{attributes}
				sortByScore={$personalizedSearch.classifyProductsEnabled}
			/>
		{/await}
	</div>
</section>

<style>
	@keyframes gentleFloat {
		0% {
			transform: translateY(0) scale(1);
		}
		50% {
			transform: translateY(-8px) scale(1.05);
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}

	.decorative-svg {
		pointer-events: none;
		position: absolute;
		z-index: -10;
		opacity: 0.7;
		filter: brightness(1.15) grayscale(0.15);
		animation: gentleFloat 7s ease-in-out infinite;

		@media (prefers-color-scheme: dark) {
			opacity: 0.2;
		}
	}
</style>
