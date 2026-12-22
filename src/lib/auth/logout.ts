import { createKeycloakApi } from '#lib/api.js';
import { OAUTH_LOGOUT_REDIRECT_URI } from '#lib/const.js';
import { trackOffEvent } from '#lib/analytics.js';
import { withLocationPrefix } from '#lib/location-link.js';
import { clearAuthTokens } from '#lib/stores/auth.js';
import { parseUrlLocation, stripUrlLocation } from '#lib/url-location.js';
import { getSafeRedirectUrl } from '#lib/utils.js';

function base64UrlEncode(bytes: Uint8Array): string {
	const base64 = btoa(String.fromCharCode(...bytes));
	return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/** The page to show after logout: the current one, or the closest page that works without an account. */
function getLogoutRedirect(url: URL): string {
	const path = stripUrlLocation(url.pathname);

	if (path === '/dashboard' || path === '/loginrequired' || path.startsWith('/oauth/')) {
		return withLocationPrefix('/', parseUrlLocation(url.pathname));
	}
	if (/^\/products\/[^/]+\/edit$/.test(path)) {
		return url.pathname.slice(0, -'/edit'.length);
	}
	return url.pathname + url.search;
}

export function startLogout(): void {
	const state = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
	sessionStorage.setItem('logoutState', state);

	const url = new URL(window.location.href);
	sessionStorage.setItem('logoutRedirect', getLogoutRedirect(url));
	const logoutUrl = createKeycloakApi(fetch, url).logoutUrl({
		refreshToken: '',
		postLogoutRedirectUri: OAUTH_LOGOUT_REDIRECT_URI(url),
		state
	});

	window.location.assign(logoutUrl);
}

/** Clears the session and returns the path to send the user to. */
export function completeLogout(returnedState: string | null): string {
	const storedState = sessionStorage.getItem('logoutState');

	if (!returnedState || !storedState || returnedState !== storedState) {
		throw new Error('Logout callback state validation failed');
	}

	sessionStorage.removeItem('logoutState');
	clearAuthTokens();
	trackOffEvent('account', 'logout_succeeded');

	const redirectUrl = sessionStorage.getItem('logoutRedirect');
	sessionStorage.removeItem('logoutRedirect');
	return getSafeRedirectUrl(redirectUrl, window.location.origin);
}
