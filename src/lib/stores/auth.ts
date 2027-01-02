import { persisted } from 'svelte-local-storage-store';
import { get } from 'svelte/store';
import { decodeJwt } from 'jose';
import { browser } from '$app/env';
import { TokenRequestError, type KeycloakTokens } from '#lib/api/keycloak.js';
import { createKeycloakApi } from '#lib/api.js';

// Module-level variable to track ongoing refresh operations
// This prevents multiple concurrent refresh attempts (race conditions)
let refreshPromise: Promise<KeycloakTokens> | null = null;

const STORAGE_KEY = 'userAuthTokens';

export const userAuthTokens = persisted<KeycloakTokens | null>(STORAGE_KEY, null);

/**
 * Reads localStorage itself: the store learns about another tab's login only after an event.
 * Returns undefined when it cannot be read, so that the caller does not delete what it cannot see.
 */
function persistedRefreshToken(): string | undefined {
	if (!browser) return get(userAuthTokens)?.refresh_token;
	try {
		return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')?.refresh_token;
	} catch (error) {
		console.error('Could not read the stored login:', error);
		return undefined;
	}
}

/** Thrown instead of sending a write when there is no session, or Keycloak has ended it. */
export class LoginRequiredError extends Error {
	constructor() {
		super('Login required');
		this.name = 'LoginRequiredError';
	}
}

/**
 * Refreshes the access token using the stored refresh token.
 * @returns the new JWT tokens containing access, refresh, and ID tokens.
 */
export async function renewAccessToken(url: URL) {
	const refreshToken = get(userAuthTokens)?.refresh_token;

	if (!refreshToken) {
		throw new Error('No refresh token available');
	}

	return await createKeycloakApi(fetch, url).refreshTokens(refreshToken);
}

/**
 * Initiates a token refresh with deduplication logic.
 * If a refresh is already in progress, returns the existing promise.
 * Otherwise, starts a new refresh operation.
 * @param url - the current URL (needed for redirect_uri)
 * @returns promise that resolves to new authentication tokens
 */
function initiateTokenRefresh(url: URL): Promise<KeycloakTokens> {
	// If a refresh is already in progress, wait for it
	if (refreshPromise) {
		return refreshPromise;
	}

	const usedRefreshToken = get(userAuthTokens)?.refresh_token;

	// Start a new refresh operation with deduplication
	refreshPromise = renewAccessToken(url)
		.then((newTokens) => {
			saveAuthTokens(newTokens);
			return newTokens;
		})
		.catch((error) => {
			// Only `invalid_grant` means the session is over: other failures can be temporary.
			// Keep the tokens if a new login or another tab replaced them in the meantime.
			if (
				error instanceof TokenRequestError &&
				error.code === 'invalid_grant' &&
				persistedRefreshToken() === usedRefreshToken
			) {
				clearAuthTokens();
			}
			throw error;
		})
		.finally(() => {
			// Clear the promise once the refresh is complete (success or failure)
			refreshPromise = null;
		});

	return refreshPromise;
}

/**
 * Ensures valid authentication tokens are available, refreshing them if necessary.
 * This function implements token refresh deduplication - if multiple calls happen
 * simultaneously, they will all wait for the same refresh operation to complete.
 * @param url - the current URL (needed for redirect_uri)
 * @returns valid authentication tokens
 */
export async function ensureValidToken(url: URL): Promise<KeycloakTokens> {
	const tokens = get(userAuthTokens);

	if (!tokens) {
		throw new Error('No authentication tokens available');
	}

	// If token is still valid, return it immediately
	if (!isTokenExpired(tokens)) {
		return tokens;
	}

	// Initiate refresh with deduplication
	return initiateTokenRefresh(url);
}

/**
 * Saves the JWT tokens to the local storage store.
 * @param jwt - the JWT tokens containing access, refresh, and ID tokens.
 */
export function saveAuthTokens(tokens: KeycloakTokens) {
	userAuthTokens.set(tokens);
}

export function getAuthTokens() {
	return get(userAuthTokens);
}

export function clearAuthTokens() {
	userAuthTokens.set(null);
}

const CLOCK_SKEW_SECONDS = 30;

/**
 * Checks if the access token is expired or will expire soon.
 * @param tokens - the authentication tokens
 * @param bufferSeconds - number of seconds before expiration to consider token expired (default: 60)
 * @returns true if the token is expired or will expire within the buffer period
 */
export function isTokenExpired(tokens: KeycloakTokens, bufferSeconds = 60): boolean {
	try {
		const payload = decodeJwt(tokens.access_token);

		// If exp is missing, treat token as invalid
		if (!payload.exp) {
			return true;
		}

		const nowInSeconds = Math.floor(Date.now() / 1000);
		return nowInSeconds >= payload.exp - bufferSeconds - CLOCK_SKEW_SECONDS;
	} catch (error) {
		console.error('Failed to parse token expiration:', error);
		return true;
	}
}

export function wrapFetchWithAuth(fetch: typeof window.fetch): typeof window.fetch {
	const appHeaderValue = `Explorer (v. ${import.meta.env.PACKAGE_VERSION})`;

	return async (input, init) => {
		const headers = new Headers(input instanceof Request ? input.headers : undefined);
		// Add any headers from the init object
		if (init?.headers) {
			const initHeaders = new Headers(init.headers);
			initHeaders.forEach((value, key) => headers.set(key, value));
		}
		// Add the application identification header
		headers.set('X-User-Agent', appHeaderValue);

		const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
		const isRead = ['GET', 'HEAD'].includes(method.toUpperCase());

		// Reads also work without a login. Writes need one: the server answers 200 to an anonymous
		// product edit and ignores it, so sending it would look like a successful save.
		const fetchWithoutLogin = (reason?: unknown) => {
			if (!isRead) throw get(userAuthTokens) ? reason : new LoginRequiredError();
			headers.delete('Authorization');
			return fetch(input, { ...init, headers });
		};

		if (!get(userAuthTokens)) {
			return fetchWithoutLogin();
		}

		// Proactively ensure token is valid before making the request
		// This prevents unnecessary 401 errors and reduces failed requests
		const url = new URL(window.location.href);
		let tokens: KeycloakTokens;
		try {
			tokens = await ensureValidToken(url);
		} catch (error) {
			return fetchWithoutLogin(error);
		}

		// Add the valid access token to the Authorization header
		headers.set('Authorization', 'Bearer ' + tokens.access_token);
		// Sending a Request uses up its body, so keep a copy for the retry
		const retryInput = input instanceof Request ? input.clone() : input;
		const response = await fetch(input, { ...init, headers });
		if (response.status !== 401) {
			return response;
		}

		// If still getting 401 (e.g., token was revoked), try one more refresh
		// Use the deduplication logic to prevent refresh storms
		// when multiple parallel requests all get 401 responses
		try {
			tokens = await initiateTokenRefresh(url);
		} catch (error) {
			return fetchWithoutLogin(error);
		}

		headers.set('Authorization', 'Bearer ' + tokens.access_token);
		return fetch(retryInput, { ...init, headers });
	};
}
