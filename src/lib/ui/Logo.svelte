<script lang="ts">
	import type { ClassValue } from 'svelte/elements';
	import { getWebsiteCtx } from '#lib/stores/website.js';
	import { WEBSITE_FLAVOR_METADATA } from '#lib/flavor.js';
	import { STATIC_HOST } from '#lib/const.js';

	let websiteCtx = getWebsiteCtx();

	let logoSuffix = $derived(WEBSITE_FLAVOR_METADATA[$websiteCtx.flavor]?.reportFlavor ?? 'off');

	let {
		class: className = '',
		mono = false,
		fetchpriority
	}: {
		mono?: boolean;
		fetchpriority?: 'high' | 'low' | 'auto';
		class?: ClassValue;
	} = $props();

	let logoBaseUrl = $derived(`${STATIC_HOST}/images/logos/${logoSuffix}-logo-horizontal`);
	let darkLogoUrl = $derived(`${logoBaseUrl}-${mono ? 'mono-white' : 'dark'}.svg`);
	let lightLogoUrl = $derived(`${logoBaseUrl}-${mono ? 'mono-black' : 'light'}.svg`);
</script>

<div class={className}>
	<img
		src={lightLogoUrl}
		{fetchpriority}
		alt="Open Food Facts Explorer"
		class="h-full w-full object-contain dark:hidden"
	/>
	<img
		src={darkLogoUrl}
		{fetchpriority}
		alt="Open Food Facts Explorer"
		class="hidden h-full w-full object-contain dark:block"
	/>
</div>
