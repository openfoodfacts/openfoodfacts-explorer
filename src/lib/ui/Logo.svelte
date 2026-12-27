<script lang="ts">
	import { onMount } from 'svelte';
	import { getWebsiteCtx } from '#lib/stores/website.js';
	import { WEBSITE_FLAVOR_METADATA } from '#lib/flavor.js';
	import { STATIC_HOST } from '#lib/const.js';
	import { preferences } from '#lib/settings.js';

	let websiteCtx = getWebsiteCtx();

	let logoSuffix = $derived(WEBSITE_FLAVOR_METADATA[$websiteCtx.flavor]?.reportFlavor ?? 'off');

	let isSystemDark = $state(false);

	onMount(() => {
		const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

		isSystemDark = mediaQuery.matches;

		const update = (event: MediaQueryListEvent) => {
			isSystemDark = event.matches;
		};

		mediaQuery.addEventListener('change', update);

		return () => mediaQuery.removeEventListener('change', update);
	});

	let isDark = $derived(
		$preferences.theme === 'dark' || ($preferences.theme === 'system' && isSystemDark)
	);

	let {
		class: className = '',
		mono = false,
		fetchpriority
	}: {
		mono?: boolean;
		fetchpriority?: 'high' | 'low' | 'auto';
		class?: string;
	} = $props();

	let logoSrc = $derived(
		`${STATIC_HOST}/images/logos/${logoSuffix}-logo-horizontal-${mono ? (isDark ? 'mono-white' : 'mono-black') : isDark ? 'dark' : 'light'}.svg`
	);
</script>

<picture class={className}>
	<img
		src={logoSrc}
		{fetchpriority}
		alt="Open Food Facts Explorer"
		class="h-full w-full object-contain"
	/>
</picture>
