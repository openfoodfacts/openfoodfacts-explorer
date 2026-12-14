<script lang="ts">
	import { page } from '$app/state';

	import { saveAuthTokens } from '#lib/stores/auth.js';
	import { goto } from '#lib/navigation.js';
	import { onMount } from 'svelte';
	import { resolve } from '#lib/paths.js';
	import { createKeycloakApi } from '#lib/api.js';
	import { getSafeRedirectUrl } from '#lib/utils.js';
	import { trackOffEvent } from '#lib/analytics.js';
	import { _ } from '#lib/i18n/index.js';

	async function doPkceExchange() {
		const url = new URL(page.url.href);

		const returnedState = url.searchParams.get('state');
		const storedState = localStorage.getItem('authState');

		if (!returnedState || returnedState !== storedState) {
			console.error('State validation failed');
			throw new Error('Authentication failed: Invalid state parameter');
		}

		localStorage.removeItem('authState');

		const verifier = localStorage.getItem('verifier');
		const code = url.searchParams.get('code');

		if (!verifier) {
			console.error('Missing PKCE verifier in localStorage');
			throw new Error('Authentication failed: Missing PKCE verifier');
		}
		if (!code) {
			console.error('Missing authorization code in URL');
			throw new Error('Authentication failed: Missing authorization code');
		}

		try {
			const jwt = await createKeycloakApi(fetch, url).exchangeCode({
				code,
				verifier
			});
			localStorage.removeItem('verifier');
			saveAuthTokens(jwt);
			trackOffEvent('account', 'login_succeeded');

			const redirectUrl = localStorage.getItem('authRedirect');
			localStorage.removeItem('authRedirect');

			// Verify the destination is same-origin
			const targetPath = getSafeRedirectUrl(redirectUrl, url.origin);

			await goto(targetPath, { replaceState: true });
		} catch (error) {
			console.error('Token exchange failed:', error);
			throw new Error('Authentication failed: Token exchange error', { cause: error });
		}
	}

	let loginResult: Promise<void> | null = $state(null);

	onMount(() => {
		loginResult = doPkceExchange();
	});
</script>

<div class="flex h-screen w-full items-center justify-center">
	<div class="text-center">
		{#if loginResult}
			{#await loginResult}
				<div class="mb-4 text-4xl font-bold">
					{$_('oauth.login_callback.in_progress', { default: 'Logging in...' })}
				</div>
				<progress class="progress my-3 w-56 progress-primary"></progress>
				<p class="text-lg text-gray-600">
					{$_('oauth.login_callback.redirect_shortly', {
						default: 'You will be redirected shortly.'
					})}
				</p>
			{:then}
				<div class="mb-4 text-4xl font-bold text-green-600">
					{$_('oauth.login_callback.success', { default: 'Login Successful' })}
				</div>
				<p class="text-lg text-gray-600">
					{$_('oauth.login_callback.redirecting', { default: 'Redirecting...' })}
				</p>
			{:catch error}
				<div class="mb-4 text-4xl font-bold text-red-600">
					{$_('oauth.login_callback.failed', { default: 'Login Failed' })}
				</div>
				<p class="text-lg text-base-content">{error.message}</p>

				<a class="btn mt-4 btn-outline btn-primary" href={resolve('oauth/login')}>
					{$_('oauth.login_callback.try_again', { default: 'Try Again' })}
				</a>
			{/await}
		{/if}
	</div>
</div>
