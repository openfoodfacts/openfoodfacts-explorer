<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';

	import { prepareLoginRedirect } from '#lib/auth/login.js';
	import { _ } from '#lib/i18n/index.js';
	import { resolve } from '#lib/paths.js';

	let redirectFailed = $state(false);

	onMount(async () => {
		try {
			const result = await prepareLoginRedirect(new URL(page.url.href));
			const destination = result.alreadyAuthenticated ? result.targetPath : result.loginUrl;

			// Replace /oauth/login in browser history so Back does not re-trigger login.
			window.location.replace(destination);
		} catch (error) {
			console.error('Failed to start login redirect:', error);
			redirectFailed = true;
		}
	});
</script>

<div class="flex h-screen w-full items-center justify-center">
	<div class="text-center">
		{#if redirectFailed}
			<p class="mb-4 text-xl font-medium text-error">
				{$_('oauth.login.failed', {
					default: 'Login could not be started. Please try again.'
				})}
			</p>
			<a class="btn btn-outline btn-primary" href={resolve('/')}>
				{$_('oauth.logout.return_home', { default: 'Return home' })}
			</a>
		{:else}
			<p class="mb-4 text-xl font-medium">
				{$_('oauth.login.in_progress', { default: 'Redirecting to login…' })}
			</p>
			<progress class="progress w-56 progress-primary"></progress>
		{/if}
	</div>
</div>
