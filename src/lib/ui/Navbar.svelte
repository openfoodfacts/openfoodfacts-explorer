<script>
	import { resolve } from '#lib/paths.js';
	import { _, getLocale, locale } from '#lib/i18n/index.js';
	import { page } from '$app/state';
	import { shouldBeContainer } from '#lib/layout.js';
	import { OPEN_PRICES_BASE_URL } from '#lib/const.js';
	import { preferences } from '#lib/settings.js';
	import { resolveProPlatformUrl } from '#lib/url-location.js';
	import ExploreByMenu from '#lib/ui/ExploreByMenu.svelte';

	const proPlatformUrl = $derived(
		resolveProPlatformUrl(
			page.url.pathname,
			$preferences.country,
			$preferences.locale ?? $locale ?? getLocale()
		)
	);

	const navItems = $derived([
		{ name: 'discover_link', href: resolve('/static/[id]', { id: 'discover' }) },
		{ name: 'contribute_link', href: resolve('/static/[id]', { id: 'contribute' }) },
		{ name: 'producers_link', href: proPlatformUrl, external: true },
		{ name: 'prices_link', href: OPEN_PRICES_BASE_URL, external: true }
	]);
</script>

<nav class="mt-2 bg-secondary px-4 {!shouldBeContainer(page.url.pathname) ? '' : 'mb-8'}">
	<ul class="flex justify-center">
		<div class="m-2 flex w-3/4 items-center justify-evenly 2xl:w-[60%]">
			{#each navItems as item (item.name)}
				<li>
					<a
						href={item.href}
						target={item.external ? '_blank' : undefined}
						rel={item.external ? 'noopener noreferrer' : undefined}
						class="font-medium text-secondary-content hover:underline"
					>
						{$_(item.name)}
					</a>
				</li>
			{/each}
			<ExploreByMenu />
		</div>
	</ul>
</nav>
