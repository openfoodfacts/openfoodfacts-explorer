<script lang="ts">
	import { page } from '$app/state';
	import type { Alternate } from '#lib/canonical/shared.js';

	type Props = {
		title: string;
		description: string;
		imageUrl?: string;
		url?: string;
		canonicalUrl?: string;
		alternates?: Alternate[];
		type?: 'website' | 'product' | 'article' | 'profile';
	};

	let {
		title,
		description,
		imageUrl = '',
		url = page.url.toString(),
		canonicalUrl,
		alternates = [],
		type = 'website'
	}: Props = $props();

	const siteTitle = 'Open Food Facts';
	let fullTitle = $derived(title === siteTitle ? siteTitle : `${title} - ${siteTitle}`);
</script>

<svelte:head>
	<!-- HTML Meta Tags -->
	<title>{fullTitle}</title>
	{#if canonicalUrl}
		<link rel="canonical" href={canonicalUrl} />
	{/if}
	{#each alternates as { hreflang, href } (hreflang)}
		<link rel="alternate" {hreflang} {href} />
	{/each}
	<meta property="og:logo" content="/favicon.ico" />
	<meta name="description" content={description} />

	<!-- Facebook Meta Tags -->
	<meta property="og:url" content={url} />
	<meta property="og:type" content={type} />
	<meta property="og:title" content={fullTitle} />
	<meta property="og:description" content={description} />
	<meta property="og:image" content={imageUrl} />

	<!-- Twitter Meta Tags -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta property="twitter:domain" content={page.url.hostname} />
	<meta property="twitter:url" content={url} />
	<meta name="twitter:title" content={fullTitle} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={imageUrl} />
</svelte:head>
