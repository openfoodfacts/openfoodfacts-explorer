<script lang="ts">
	import { onMount, type Component } from 'svelte';

	import '../app.css';
	import 'leaflet/dist/leaflet.css';
	import '@fontsource-variable/plus-jakarta-sans';

	import { goto } from '#lib/navigation.js';
	import { navigating, page } from '$app/state';
	import { slide } from 'svelte/transition';

	import Logo from '#lib/ui/Logo.svelte';
	import Navbar from '#lib/ui/Navbar.svelte';
	import Footer from '#lib/ui/Footer.svelte';
	import SearchBar from '#lib/ui/SearchBar.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import SlowServerDialog from '#lib/ui/SlowServerDialog.svelte';
	import EnvironmentNotice from '#lib/ui/EnvironmentNotice.svelte';
	import IconMdiCog from '@iconify-svelte/mdi/cog';
	import IconMdiHelpCircleOutline from '@iconify-svelte/mdi/help-circle-outline';
	import IconMdiMagnify from '@iconify-svelte/mdi/magnify';
	import IconMdiClose from '@iconify-svelte/mdi/close';
	import IconMdiMenu from '@iconify-svelte/mdi/menu';
	import IconMdiLogin from '@iconify-svelte/mdi/login';
	import IconMdiLogout from '@iconify-svelte/mdi/logout';
	import IconMdiAccountCircle from '@iconify-svelte/mdi/account-circle';
	import IconMdiViewDashboardOutline from '@iconify-svelte/mdi/view-dashboard-outline';
	import IconMdiCalculator from '@iconify-svelte/mdi/calculator';
	import { toggleCalculator } from '#lib/stores/calculatorStore.js';
	import CompareFloatingButton from '#lib/ui/CompareFloatingButton.svelte';
	import NutritionCalculator from '#lib/ui/NutritionCalculator.svelte';
	import ExploreByMenu from '#lib/ui/ExploreByMenu.svelte';

	import { _, getLocale, getLocaleForUrl, locale } from '#lib/i18n/index.js';
	import { startLogout } from '#lib/auth/logout.js';
	import {
		IMAGE_HOST,
		MATOMO_HOST,
		MATOMO_SITE_ID,
		OPEN_PRICES_BASE_URL,
		ROBOTOFF_URL
	} from '#lib/const.js';
	import { userInfo } from '#lib/stores/user.js';
	import { extractQuery } from '#lib/search/lucene.js';
	import { dev } from '$app/env';
	import type { LayoutProps } from './$types';
	import { getWebsiteFlavorFromParam } from '#lib/flavor.js';
	import { createWebsiteCtx } from '#lib/stores/website.js';
	import { setToastCtx, type Toast as ToastType, type ToastContext } from '#lib/stores/toasts.js';
	import Shortcuts from './Shortcuts.svelte';
	import { setShortcutCtx, type Shortcut } from '#lib/stores/shortcuts.js';
	import { getLanguageCode, preferences, runPreferencesMigrations } from '#lib/settings.js';
	import { SvelteMap } from 'svelte/reactivity';
	import { shouldBeContainer } from '#lib/layout.js';
	import { resolve, resolveForUrl } from '#lib/paths.js';
	import { formatUrlLocation, parseUrlLocation, stripUrlLocation } from '#lib/url-location.js';
	import { pwaInstallStore, type BeforeInstallPromptEvent } from '#lib/stores/pwa.svelte.js';

	// == Global website context setup ==
	const websiteCtx = createWebsiteCtx();

	function syncWebsiteFlavor(url: URL) {
		const landingFlavor = getWebsiteFlavorFromParam(url.searchParams.get('flavor'));
		websiteCtx.update((ctx) => ({
			...ctx,
			flavor: landingFlavor ?? 'food',
			forcedFlavor: landingFlavor ?? null
		}));
	}

	syncWebsiteFlavor(new URL(page.url.href));

	let MatomoComponent = $state<Component<{
		url: string;
		siteId: number;
		linkTracking?: boolean | null;
	}> | null>(null);

	onMount(async () => {
		try {
			const mod = await import('#lib/matomo/index.js');
			MatomoComponent = mod.Matomo;
		} catch {
			console.warn('Matomo analytics failed to load or was blocked.');
		}
	});

	$effect(() => {
		syncWebsiteFlavor(new URL(page.url.href));
	});

	$effect(() => {
		locale.set(getLocaleForUrl(page.url));
	});

	// == Global toast context setup ==
	let toasts = $state<ToastType[]>([]);
	let toastId = 0;

	function addToast(
		message: string,
		type: 'success' | 'error' | 'warning' | 'info' = 'info',
		duration: number = 5000
	) {
		const id = `toast-${++toastId}`;
		const toast: ToastType = { id, message, type, duration };

		toasts = [...toasts, toast];

		// Auto-remove toast after duration
		if (duration > 0) {
			setTimeout(() => {
				removeToast(id);
			}, duration);
		}

		return id;
	}

	function removeToast(id: string) {
		toasts = toasts.filter((toast) => toast.id !== id);
	}

	function clearAllToasts() {
		toasts = [];
	}

	const toastCtx: ToastContext = {
		get toasts() {
			return toasts;
		},
		success: (message: string, duration?: number) => addToast(message, 'success', duration),
		error: (message: string, duration?: number) => addToast(message, 'error', duration),
		warning: (message: string, duration?: number) => addToast(message, 'warning', duration),
		info: (message: string, duration?: number) => addToast(message, 'info', duration),
		remove: removeToast,
		clear: clearAllToasts
	};
	setToastCtx(() => toastCtx);

	// == Global shortcuts context setup ==

	let shortcutsComp: Shortcuts;
	let shortcuts = new SvelteMap<string, Shortcut>([
		[
			'Shift+?',
			{
				get description() {
					return $_('help.show_shortcuts', { default: 'Show this help modal' });
				},
				action: () => shortcutsComp.show()
			}
		]
		// Add more shortcuts here
	]);

	setShortcutCtx(() => shortcuts);

	// Load OpenFoodFacts Web Components

	onMount(async () => {
		await import('@openfoodfacts/openfoodfacts-webcomponents');
	});

	// == PWA install prompt ==
	// The browser fires `beforeinstallprompt` once, early, when the site is
	// considered installable (manifest + service worker present). We must
	// intercept it here (root layout) rather than inside the Settings page,
	// because the user may not visit Settings until much later.
	// Similarly, `appinstalled` must be handled here so installing via the
	// browser menu on any page clears the stored prompt and shows feedback.
	onMount(() => {
		function handleBeforeInstallPrompt(e: Event) {
			e.preventDefault(); // prevent the browser's default mini-infobar
			pwaInstallStore.capture(e as BeforeInstallPromptEvent);
		}

		function handleAppInstalled() {
			pwaInstallStore.clear();
			toastCtx.success($_('pwa.install_success', { default: 'App installed successfully!' }));
		}

		window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
		window.addEventListener('appinstalled', handleAppInstalled);

		return () => {
			window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
			window.removeEventListener('appinstalled', handleAppInstalled);
		};
	});

	// == Global User Permissions Context ==

	import { setPermissionsCtx, type UserPermissionsContext } from '#lib/stores/user.js';
	import { fetchCurrentUserPermissions } from '#lib/api/permissions.js';
	import { wrapFetchWithAuth } from '#lib/stores/auth.js';

	let permissionsCtx = $state<UserPermissionsContext>({
		isAdmin: false,
		isModerator: false
	});

	setPermissionsCtx(() => permissionsCtx);

	$effect(() => {
		// Runs whenever the derived $userInfo changes (i.e. user logs in or logs out)
		if ($userInfo && $userInfo.preferred_username) {
			// Ignore responses for a previous user if they log out or switch accounts mid-request
			let cancelled = false;
			const authFetch = wrapFetchWithAuth(globalThis.fetch);
			fetchCurrentUserPermissions(authFetch).then(({ data }) => {
				if (cancelled) return;
				if (data && data.status === 'success' && data.user) {
					permissionsCtx.isAdmin = data.user.admin === 1;
					permissionsCtx.isModerator = data.user.moderator === 1;
				} else {
					permissionsCtx.isAdmin = false;
					permissionsCtx.isModerator = false;
				}
			});
			return () => {
				cancelled = true;
			};
		} else {
			// Clear roles when logged out
			permissionsCtx.isAdmin = false;
			permissionsCtx.isModerator = false;
		}
	});

	// == Layout logic ==

	let searchQuery: string = $state('');

	let { children }: LayoutProps = $props();

	function updateSearchQuery(url: URL) {
		const q = url.searchParams.get('q') ?? '';
		searchQuery = extractQuery(q);
	}
	// update searchQuery when the ?q parameter changes
	$effect(() => {
		updateSearchQuery(new URL(page.url.href));
	});

	let isSearching = $state(false);

	async function gotoProductsSearch() {
		isSearching = true;
		await goto(resolve('search') + '?q=' + encodeURIComponent(searchQuery));
		isSearching = false;
	}

	function getLoginUrl(url: URL) {
		const location = parseUrlLocation(url.pathname);
		const target = location
			? url
			: new URL(
					`/${formatUrlLocation($preferences.country, getLanguageCode($preferences.locale ?? getLocale()))}`,
					url
				);
		// Logging in from the home page lands on the contributor dashboard.
		// From any other page, return to where the user was.
		const redirectTo =
			stripUrlLocation(url.pathname) === '/'
				? resolveForUrl(target, '/dashboard')
				: url.pathname + url.search;
		return resolveForUrl(target, 'oauth/login') + '?redirect=' + encodeURIComponent(redirectTo);
	}

	let searchActive = $state(false);
	let accordionOpen = $state(false);
	const mobileMenuId = 'mobile-menu-panel';

	// Automatically close mobile menu on navigation
	$effect(() => {
		// track dependency
		const _ = page.url.pathname;
		accordionOpen = false;
	});

	let config: HTMLElement;

	onMount(() => {
		runPreferencesMigrations();
		const unsubscribe = locale.subscribe((locale) => {
			const lang = locale?.split('-')[0]?.toLowerCase();

			config.setAttribute('language-code', lang ?? 'en');
		});
		return () => {
			unsubscribe();
		};
	});
</script>

<svelte:head>
	<title>Open Food Facts</title>
	<meta name="viewport" content="width=device-width, initial-scale=1" />
</svelte:head>

{#if MatomoComponent}
	<MatomoComponent url={MATOMO_HOST} siteId={MATOMO_SITE_ID} linkTracking={true} />
{/if}

<Shortcuts {shortcuts} bind:this={shortcutsComp} />

<div class="hidden">
	<!-- Global OpenFoodFacts Web Components Configuration -->
	<off-webcomponents-configuration
		bind:this={config}
		language-code={getLanguageCode($locale ?? getLocale())}
		assets-images-path="/assets/webcomponents"
		robotoff-configuration={JSON.stringify({
			dryRun: dev,
			apiUrl: new URL('/api/v1', ROBOTOFF_URL).toString(),
			imgUrl: IMAGE_HOST + '/images/products'
		})}
	>
	</off-webcomponents-configuration>
</div>

{#if navigating.to != null}
	<progress class="progress fixed top-0 left-0 z-50 h-1 w-full rounded-none progress-secondary"
	></progress>
{/if}

<EnvironmentNotice />

<!-- Desktop Header -->
<div class="hidden xl:block">
	<div class="flex justify-center">
		<div class="navbar flex max-w-7xl bg-base-100 px-10">
			<div class="navbar-start">
				<a href={resolve('/')}> <Logo fetchpriority="high" /> </a>
			</div>
			<div class="navbar-center">
				<SearchBar bind:searchQuery onSearch={gotoProductsSearch} loading={isSearching} />
			</div>
			<div class="navbar-end gap-2">
				<!-- Shortcuts button -->
				<button
					class="btn btn-ghost"
					title={$_('help.button')}
					aria-label={$_('help.button')}
					onclick={() => shortcutsComp.show()}
				>
					<IconMdiHelpCircleOutline class="w-6" />
				</button>
				<!-- Settings button -->
				<a
					class="btn link btn-ghost"
					href={resolve('settings')}
					aria-label={$_('settings_link')}
					title={$_('settings_link')}
				>
					<IconMdiCog class="w-6" />
				</a>
				{#if $userInfo != null}
					<div class="dropdown dropdown-end">
						<div tabindex="0" role="button" class="btn btn-ghost">
							<IconMdiAccountCircle class="h-6 w-6 text-secondary" />
						</div>
						<ul
							class="menu dropdown-content z-50 mt-1 w-52 rounded-box border border-base-300 bg-base-100 p-2 shadow-xl"
						>
							<li
								class="menu-title px-4 py-2 text-xs font-semibold tracking-wider text-base-content/60 uppercase"
							>
								{$_('navbar.welcome', { default: 'User Menu' })}
							</li>
							<li>
								<a
									href={resolve('/dashboard')}
									class="flex gap-2 px-4 py-2 hover:bg-base-200 hover:text-base-content active:bg-primary active:text-primary-content"
								>
									<IconMdiViewDashboardOutline class="h-5 w-5" />
									<span>{$_('navbar.dashboard', { default: 'Dashboard' })}</span>
								</a>
							</li>
							<li>
								<a
									href={resolve('/users/[user]', { user: $userInfo.preferred_username })}
									class="flex gap-2 px-4 py-2 hover:bg-base-200 hover:text-base-content active:bg-primary active:text-primary-content"
								>
									<IconMdiAccountCircle class="h-5 w-5" />
									<span>{$_('navbar.account', { default: 'Account' })}</span>
								</a>
							</li>
							<li>
								<button
									onclick={toggleCalculator}
									class="flex w-full gap-2 px-4 py-2 hover:bg-base-200 hover:text-base-content active:bg-primary active:text-primary-content"
								>
									<IconMdiCalculator class="h-5 w-5" />
									<span>{$_('calculator.title', { default: 'Calculator' })}</span>
								</button>
							</li>
							<div class="divider my-1"></div>
							<li>
								<button
									type="button"
									onclick={() => startLogout(page.data.logoutRedirect)}
									class="flex gap-2 px-4 py-2 text-error hover:bg-error/10 active:bg-error active:text-error-content"
								>
									<IconMdiLogout class="h-5 w-5" />
									<span>{$_('navbar.logout', { default: 'Logout' })}</span>
								</button>
							</li>
						</ul>
					</div>
				{:else}
					<a
						rel="external"
						class="btn gap-2 rounded-full border-base-300 btn-outline px-4 transition-all duration-300 hover:border-primary hover:bg-primary hover:text-primary-content"
						href={getLoginUrl(new URL(page.url.href))}
					>
						<IconMdiLogin class="h-5 w-5" />
						<span>{$_('navbar.login', { default: 'Login' })}</span>
					</a>
				{/if}
			</div>
		</div>
	</div>

	<!-- Only show Navbar on lg and up -->
	<div>
		<Navbar />
	</div>
</div>

<!-- Mobile Header -->
<div class="top-0 right-0 left-0 z-50 mx-4 mb-2 bg-base-100 xl:hidden">
	<div class="navbar mx-auto mt-2 mb-2 bg-base-100 px-0">
		<div class="navbar-start">
			<a href={resolve('/')}>
				<Logo fetchpriority="high" />
			</a>
		</div>
		<div class="navbar-end flex gap-1 sm:gap-2">
			<button
				aria-label={$_('search.button')}
				class="btn btn-square text-lg btn-secondary"
				onclick={() => {
					searchActive = !searchActive;
				}}
			>
				<IconMdiMagnify class="h-5 w-5" />
			</button>
			<button
				type="button"
				title={$_('menu.button')}
				aria-label={$_('menu.button')}
				aria-expanded={accordionOpen}
				aria-controls={mobileMenuId}
				class="btn btn-square text-lg btn-secondary"
				onclick={() => {
					accordionOpen = !accordionOpen;
				}}
				onkeydown={(e) => {
					if (e.key === 'Escape') accordionOpen = false;
				}}
			>
				{#if accordionOpen}
					<IconMdiClose class="h-5 w-5" />
				{:else}
					<IconMdiMenu class="h-5 w-5" />
				{/if}
			</button>
		</div>
	</div>

	{#if searchActive}
		<div class="flex justify-center" transition:slide={{ duration: 200 }}>
			<SearchBar bind:searchQuery onSearch={gotoProductsSearch} loading={isSearching} />
		</div>
	{/if}
	<div
		id={mobileMenuId}
		role="region"
		aria-label={$_('menu.mobile_nav', { default: 'Mobile navigation menu' })}
		class={[
			'mt-3 flex flex-col gap-2 md:flex-row md:flex-wrap md:justify-center',
			{ hidden: !accordionOpen }
		]}
	>
		<a class="btn link btn-outline" href={resolve('/static/[id]', { id: 'discover' })}>
			{$_('discover_link')}
		</a>

		<a class="btn link btn-outline" href={resolve('/static/[id]', { id: 'contribute' })}>
			{$_('contribute_link')}
		</a>

		<a class="btn link btn-outline" href={resolve('/static/[id]', { id: 'producers' })}>
			{$_('producers_link')}
		</a>

		<a
			class="btn link btn-outline"
			href={OPEN_PRICES_BASE_URL}
			target="_blank"
			rel="noopener noreferrer"
		>
			{$_('prices_link')}
		</a>

		<ExploreByMenu mobile onNavigate={() => (accordionOpen = false)} />
		<div class="divider md:divider-horizontal"></div>
		<button
			type="button"
			class="btn link btn-outline"
			onclick={() => {
				toggleCalculator();
				accordionOpen = false;
			}}
			title={$_('calculator.title', { default: 'Calculator' })}
			aria-label={$_('calculator.title', { default: 'Calculator' })}
		>
			<span>{$_('calculator.title', { default: 'Calculator' })}</span>
		</button>
		<a
			class="btn link btn-outline"
			href={resolve('settings')}
			title={$_('settings_link')}
			aria-label={$_('settings_link')}
		>
			{$_('settings_link')}
		</a>

		{#if $userInfo != null}
			<div class="mt-2 flex w-full justify-center md:mt-0">
				<div
					class="flex w-full flex-col gap-2 rounded-box border border-base-300 bg-base-200 p-2 md:w-auto"
				>
					<div class="flex items-center gap-3 px-2 py-1.5">
						<IconMdiAccountCircle class="h-6 w-6 text-secondary" />
						<span class="truncate text-sm font-semibold text-base-content">
							{$userInfo.preferred_username}
						</span>
					</div>
					<div class="grid grid-cols-2 gap-2">
						<a class="btn gap-2 btn-outline btn-sm" href={resolve('/dashboard')}>
							<IconMdiViewDashboardOutline class="h-4 w-4" />
							<span>{$_('navbar.dashboard', { default: 'Dashboard' })}</span>
						</a>
						<a
							class="btn gap-2 btn-outline btn-sm"
							href={resolve('/users/[user]', { user: $userInfo.preferred_username })}
						>
							<IconMdiAccountCircle class="h-4 w-4" />
							<span>{$_('navbar.account', { default: 'Account' })}</span>
						</a>

						<button
							type="button"
							onclick={() => startLogout(page.data.logoutRedirect)}
							class="btn gap-2 btn-outline btn-error btn-sm"
						>
							<IconMdiLogout class="h-4 w-4" />
							<span>{$_('navbar.logout', { default: 'Logout' })}</span>
						</button>
					</div>
				</div>
			</div>
		{:else}
			<a
				rel="external"
				class="btn gap-2 rounded-full btn-outline px-5 transition-all duration-300 hover:bg-primary hover:text-primary-content"
				href={getLoginUrl(new URL(page.url.href))}
			>
				<IconMdiLogin class="h-5 w-5" />
				<span>{$_('navbar.login', { default: 'Login' })}</span>
			</a>
		{/if}
	</div>
</div>

{#if shouldBeContainer(page.url.pathname)}
	<div class="w-full">
		{@render children?.()}
	</div>
{:else}
	<div class="container mx-auto my-2 gap-4 px-4 xl:max-w-6xl">
		{@render children?.()}
	</div>
{/if}
{#if stripUrlLocation(page.url.pathname) !== '/compare'}
	<div
		class={[
			'fixed left-4',
			stripUrlLocation(page.url.pathname) === '/search'
				? 'bottom-20 z-40 lg:bottom-4 lg:z-50'
				: 'bottom-4 z-50'
		]}
	>
		<CompareFloatingButton />
	</div>
{/if}
<NutritionCalculator />
<Footer />
<Toast />
<SlowServerDialog />
