
<script lang="ts">
	import { resolve } from '#lib/paths.js';
	import { page } from '$app/state';
	import { _ } from '#lib/i18n/index.js';
	import NetworkError from '#lib/ui/NetworkError.svelte';
	import StandardError from '#lib/ui/StandardError.svelte';
	import { ERROR_TYPES } from '#lib/errors.js';
	import { trackOffEvent } from '#lib/analytics.js';

	import { ERR_PRODUCT_NOT_FOUND } from '#lib/api/errorUtils.js';

	let errorMessage = $derived(page.error?.message || '');
	let errorDetails = $derived(page.error?.errors || []);
	let isNetworkError = $derived(errorMessage === ERROR_TYPES.NETWORK_ERROR);
	let isGlobal404 = $derived(
		page.status === 404 && errorMessage !== ERR_PRODUCT_NOT_FOUND
	);

	$effect(() => {
		if (!isGlobal404) {
			for (const err of errorDetails) console.error('Error detail:', err);
		}

		trackOffEvent('system', 'error', String(page.status), errorDetails.length);
	});
</script>

<div class="flex min-h-[60vh] w-full flex-col items-center justify-center p-6">
	{#if isNetworkError}
		<NetworkError />

	{:else if isGlobal404}
		<div
			class="animate-in fade-in w-full max-w-lg rounded-3xl border
			border-base-content/10 bg-base-content/5 px-6 py-10
			text-center duration-500 sm:px-12 sm:py-12"
		>
			<!-- Compass illustration -->
			<div
				class="mx-auto mb-4 flex h-16 w-16 items-center
				justify-center rounded-full bg-base-content/10 text-4xl"
				aria-hidden="true"
			>
				🧭
			</div>

			<!-- Error code -->
			<div
				class="mb-3 text-7xl font-extrabold tracking-tight
				text-base-content sm:text-9xl"
			>
				404
			</div>

			<!-- Error heading -->
			<h1 class="mb-4 text-2xl font-bold sm:text-4xl">
				{$_('general.page_not_found', {
					default: 'Page Not Found'
				})}
			</h1>

			<!-- Error description -->
			<p
				class="mb-8 text-base leading-relaxed
				text-base-content/70 sm:text-lg"
			>
				{$_('general.page_not_found_desc', {
					default: "We looked everywhere, but we couldn't find the page you requested."
				})}
			</p>

			<!-- Return Home button -->
			<a
				href={resolve('/')}
				class="btn btn-primary btn-lg w-full gap-2 sm:w-auto"
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="m3 10 9-7 9 7" />
					<path d="M5 9v11h14V9" />
					<path d="M10 20v-6h4v6" />
				</svg>

				{$_('general.return_home', {
					default: 'Return Home'
				})}
			</a>
		</div>

	{:else if page.error != null}
		<StandardError error={page.error} />

	{:else}
		<p>{$_('general.unknown_error')}</p>
	{/if}
</div>
