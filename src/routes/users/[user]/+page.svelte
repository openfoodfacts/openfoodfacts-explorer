<script lang="ts">
	import { resolve } from '#lib/paths.js';
	import WcProductCard from '#lib/ui/WcProductCard.svelte';
	import Metadata from '#lib/Metadata.svelte';
	import { _, getNumberFormatter } from '#lib/i18n/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { contributor, editor, photographer, user } = $derived(data);

	import ShoppingCartIcon from './shopping-cart.svg';
	import ScaleIcon from './scale.svg';
	import CameraIcon from './camera.svg';

	let cards = $derived([
		{
			title: $_('dashboard.products_created', { default: 'Products Created' }),
			count: contributor.count,
			facet: 'contributors',
			icon: ShoppingCartIcon
		},
		{
			title: $_('dashboard.products_edited', { default: 'Products Edited' }),
			count: editor.count,
			facet: 'editors',
			icon: ScaleIcon
		},
		{
			title: $_('dashboard.products_photographed', { default: 'Products Photographed' }),
			count: photographer.count,
			facet: 'photographers',
			icon: CameraIcon
		}
	]);

	const formatNumber = (n: number) => getNumberFormatter().format(n);
</script>

<Metadata
	title={$_('dashboard.html_title', { values: { user }, default: 'Dashboard for ' + user })}
	description={$_('dashboard.html_title', { values: { user }, default: 'Dashboard for ' + user })}
	type="profile"
/>

<div
	class="flex items-center justify-between gap-4 max-md:flex-col max-md:items-start max-md:gap-2"
>
	<h1 class="my-8 text-3xl font-bold max-md:my-4">
		{$_('dashboard.title', { values: { user }, default: 'Dashboard for ' + user })}
	</h1>

	<a
		href="https://prices.openfoodfacts.org/dashboard"
		target="_blank"
		rel="noopener noreferrer"
		class="btn btn-primary max-md:w-full"
	>
		{$_('dashboard.open_prices_dashboard', { default: 'Open Prices dashboard' })}
	</a>
</div>

<div class="mb-8 grid grid-cols-1 gap-4 max-md:mt-4 md:grid-cols-3">
	{#each cards as card (card.facet)}
		<a
			href={resolve('/facets/[facet]/[value]', { facet: card.facet, value: user })}
			class="card border border-secondary bg-base-100 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
		>
			<div class="card-body flex-row items-center gap-4 text-center">
				<img src={card.icon} alt="" class="w-10" />
				<div class="flex-1">
					<h2 class="card-title justify-center">{card.title}</h2>
					<p class="w-full text-4xl font-bold">{formatNumber(card.count)}</p>
				</div>
			</div>
		</a>
	{/each}
</div>

{#if contributor.count > 0}
	<section class="mb-8">
		<h2 class="my-4 text-xl font-bold">
			{$_('dashboard.has_created', { default: 'Has Created' })}
		</h2>
		<div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
			{#each contributor.products.slice(0, 6) as product (product.code)}
				<WcProductCard {product} />
			{/each}
		</div>

		<a
			href={resolve('/facets/[facet]/[value]', { facet: 'contributors', value: user })}
			class="btn mt-4 w-full btn-outline"
		>
			{$_('dashboard.view_all_contributions', { default: 'View all contributions' })}
		</a>
	</section>
{/if}

{#if editor.count > 0}
	<section class="mb-8">
		<h2 class="my-4 text-xl font-bold">{$_('dashboard.has_edited', { default: 'Has Edited' })}</h2>
		<div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
			{#each editor.products.slice(0, 6) as product (product.code)}
				<WcProductCard {product} />
			{/each}
		</div>

		<a
			href={resolve('/facets/[facet]/[value]', { facet: 'editors', value: user })}
			class="btn mt-4 w-full btn-outline"
		>
			{$_('dashboard.view_all_edits', { default: 'View all edits' })}
		</a>
	</section>
{/if}

{#if photographer.count > 0}
	<section class="mb-8">
		<h2 class="my-4 text-xl font-bold">
			{$_('dashboard.has_photographed', { default: 'Has Photographed' })}
		</h2>
		<div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
			{#each photographer.products.slice(0, 6) as product (product.code)}
				<WcProductCard {product} />
			{/each}
		</div>

		<a
			href={resolve('/facets/[facet]/[value]', { facet: 'photographers', value: user })}
			class="btn mt-4 w-full btn-outline"
		>
			{$_('dashboard.view_all_photographs', { default: 'View all photographs' })}
		</a>
	</section>
{/if}
