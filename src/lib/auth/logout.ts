import { createKeycloakApi } from '#lib/api.js';
import { OAUTH_LOGOUT_REDIRECT_URI } from '#lib/const.js';
import { trackOffEvent } from '#lib/analytics.js';
import { withLocationPrefix } from '#lib/location-link.js';
import { clearAuthTokens } from '#lib/stores/auth.js';
import { parseUrlLocation } from '#lib/url-location.js';
import { getSafeRedirectUrl } from '#lib/utils.js';

function base64UrlEncode(bytes: Uint8Array): string {
	const base64 = btoa(String.fromCharCode(...bytes));
	return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/**
 * Logs out and comes back to the current page. A page that needs an account sets `logoutRedirect`
 * in its page data to go somewhere else instead.
 */
export function startLogout(logoutRedirect?: string): void {
	const state = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
	sessionStorage.setItem('logoutState', state);

	const url = new URL(window.location.href);
	sessionStorage.setItem(
		'logoutRedirect',
		logoutRedirect
			? withLocationPrefix(logoutRedirect, parseUrlLocation(url.pathname))
			: url.pathname + url.search + url.hash
	);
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
