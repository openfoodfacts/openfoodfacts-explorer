import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

// Run like in a browser, so the store uses localStorage. It never receives a `storage` event.
const { browserWindow } = vi.hoisted(() => {
	const items = new Map<string, string>();
	const browserWindow = {
		location: { href: 'https://explorer.example.org/' },
		addEventListener: () => {},
		removeEventListener: () => {}
	};
	Object.assign(globalThis, { window: browserWindow, document: {} });
	Object.defineProperty(globalThis, 'localStorage', {
		value: {
			getItem: (key: string) => items.get(key) ?? null,
			setItem: (key: string, value: string) => items.set(key, value)
		}
	});
	return { browserWindow };
});

vi.mock('$app/env', () => ({ browser: true }));

vi.mock('#lib/api.js', async () => {
	const { KeycloakApi } = await import('#lib/api/keycloak.js');
	return {
		createKeycloakApi: (fetch: typeof window.fetch) =>
			new KeycloakApi(fetch, {
				keycloakUrl: 'https://auth.example.org/realms/test',
				clientId: 'explorer',
				redirectUri: 'https://explorer.example.org/oauth/login/callback'
			})
	};
});

import {
	clearAuthTokens,
	getAuthTokens,
	LoginRequiredError,
	saveAuthTokens,
	userAuthTokens,
	wrapFetchWithAuth
} from './auth';

const API_URL = 'https://api.example.org/product';

const fakeJwt = (claims: object) =>
	`header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;

/** Tokens whose access token expires in `expiresIn` seconds. */
const tokens = (expiresIn: number, refreshToken: string) => ({
	access_token: fakeJwt({ exp: Math.floor(Date.now() / 1000) + expiresIn, refreshToken }),
	refresh_token: refreshToken,
	expires_in: expiresIn,
	refresh_expires_in: 0,
	token_type: 'Bearer'
});
const VALID = tokens(3600, 'stored');
const EXPIRED = tokens(-10, 'stored');
const RENEWED = tokens(3600, 'renewed');

const json = (status: number, body: unknown) => Response.json(body, { status });
const rejectRefresh = async (description = 'Invalid refresh token') =>
	json(400, { error: 'invalid_grant', error_description: description });

/** Keycloak's token endpoint. Rejects the refresh token unless a test says otherwise. */
const keycloak = vi.fn<typeof fetch>();
/** The API behind the wrapper. */
const api = vi.fn<typeof fetch>();

const send = (method: string) => wrapFetchWithAuth(api)(API_URL, { method });
const authorization = (call: number) =>
	new Headers(api.mock.calls[call][1]?.headers).get('Authorization');

beforeEach(() => {
	keycloak.mockReset().mockImplementation(() => rejectRefresh());
	api.mockReset().mockImplementation(async () => json(200, {}));
	vi.stubGlobal('fetch', keycloak);
	vi.stubGlobal('window', browserWindow);
	clearAuthTokens();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('wrapFetchWithAuth with a usable session', () => {
	it('sends a valid token without refreshing it', async () => {
		saveAuthTokens(VALID);

		await send('GET');

		expect(authorization(0)).toBe(`Bearer ${VALID.access_token}`);
		expect(keycloak).not.toHaveBeenCalled();
	});

	it.each(['GET', 'POST'])('refreshes an expired token before a %s', async (method) => {
		saveAuthTokens(EXPIRED);
		keycloak.mockResolvedValue(json(200, RENEWED));

		await send(method);

		expect(getAuthTokens()).toEqual(RENEWED);
		expect(api).toHaveBeenCalledOnce();
		expect(authorization(0)).toBe(`Bearer ${RENEWED.access_token}`);
	});

	it('shares one refresh between parallel requests', async () => {
		saveAuthTokens(EXPIRED);
		keycloak.mockResolvedValue(json(200, RENEWED));

		await Promise.all([send('GET'), send('GET'), send('POST')]);

		expect(keycloak).toHaveBeenCalledOnce();
		expect(api).toHaveBeenCalledTimes(3);
	});

	it.each(['GET', 'POST', 'PATCH'])(
		'resends a %s only once when the API answers 401',
		async (method) => {
			saveAuthTokens(VALID);
			keycloak.mockResolvedValue(json(200, RENEWED));
			api.mockResolvedValue(json(401, {}));

			const response = await send(method);

			expect(response.status).toBe(401);
			expect(api).toHaveBeenCalledTimes(2);
			expect(authorization(1)).toBe(`Bearer ${RENEWED.access_token}`);
		}
	);

	it('shares one refresh between parallel writes the API refused, and resends each once', async () => {
		saveAuthTokens(VALID);
		keycloak.mockImplementation(async () => json(200, RENEWED));
		const sent: string[] = [];
		api.mockImplementation(async (_, init) => {
			const renewed =
				new Headers(init?.headers).get('Authorization') === `Bearer ${RENEWED.access_token}`;
			sent.push(`${init?.method} ${renewed ? 'renewed' : 'refused'}`);
			return json(renewed ? 200 : 401, {});
		});

		const responses = await Promise.all([send('POST'), send('PATCH')]);

		expect(responses.map((response) => response.status)).toEqual([200, 200]);
		expect(keycloak).toHaveBeenCalledOnce();
		expect(sent.toSorted()).toEqual([
			'PATCH refused',
			'PATCH renewed',
			'POST refused',
			'POST renewed'
		]);
	});

	it('resends a Request with its body when the API answers 401', async () => {
		saveAuthTokens(VALID);
		keycloak.mockResolvedValue(json(200, RENEWED));
		// Like the real fetch, building a Request from another one uses up its body
		const sent: { method: string; body: string; type: string | null; token: string | null }[] = [];
		api.mockImplementation(async (input, init) => {
			const request = new Request(input, init);
			sent.push({
				method: request.method,
				body: await request.text(),
				type: request.headers.get('Content-Type'),
				token: request.headers.get('Authorization')
			});
			return json(sent.length === 1 ? 401 : 200, {});
		});

		// The API client sends the packaging like this
		const body = JSON.stringify({ product: { packagings: [{ shape: 'jar' }] } });
		const headers = { 'Content-Type': 'application/json' };
		const response = await wrapFetchWithAuth(api)(
			new Request(API_URL, { method: 'PATCH', body, headers })
		);

		expect(response.status).toBe(200);
		const patch = { method: 'PATCH', body, type: 'application/json' };
		expect(sent).toEqual([
			{ ...patch, token: `Bearer ${VALID.access_token}` },
			{ ...patch, token: `Bearer ${RENEWED.access_token}` }
		]);
	});

	it.each(['GET', 'POST'])('passes on a 403 to a %s without a refresh or retry', async (method) => {
		saveAuthTokens(VALID);
		api.mockResolvedValue(json(403, {}));

		const response = await send(method);

		expect(response.status).toBe(403);
		expect(api).toHaveBeenCalledOnce();
		expect(keycloak).not.toHaveBeenCalled();
		expect(getAuthTokens()).toEqual(VALID);
	});
});

describe('wrapFetchWithAuth when Keycloak rejects the refresh token', () => {
	it.each([
		['expired', 'Token is not active'],
		['revoked', 'Session not active'],
		['invalid', 'Invalid refresh token']
	])('ends the session when the token is %s', async (_, description) => {
		saveAuthTokens(EXPIRED);
		keycloak.mockImplementation(() => rejectRefresh(description));

		const response = await send('GET');

		expect(response.status).toBe(200);
		expect(getAuthTokens()).toBeNull();
	});

	it.each(['GET', 'HEAD'])('sends a %s without a login, and stops refreshing', async (method) => {
		saveAuthTokens(EXPIRED);
		const headers = { Authorization: 'Bearer stale' };

		await wrapFetchWithAuth(api)(API_URL, { method, headers });
		await send(method);

		expect(authorization(0)).toBeNull();
		expect(authorization(1)).toBeNull();
		expect(keycloak).toHaveBeenCalledOnce();
	});

	it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('never sends a %s', async (method) => {
		saveAuthTokens(EXPIRED);

		await expect(send(method)).rejects.toThrow(LoginRequiredError);
		// The session is gone now: a second attempt must not go out anonymously
		await expect(send(method)).rejects.toThrow(LoginRequiredError);

		expect(api).not.toHaveBeenCalled();
	});

	it('reads the method from a Request', async () => {
		saveAuthTokens(EXPIRED);
		const request = new Request(API_URL, { method: 'PATCH', body: '{}' });

		await expect(wrapFetchWithAuth(api)(request)).rejects.toThrow(LoginRequiredError);

		expect(api).not.toHaveBeenCalled();
	});

	it('shares the rejection between parallel requests', async () => {
		saveAuthTokens(EXPIRED);

		const [read, write] = await Promise.allSettled([send('GET'), send('POST')]);

		expect(read.status).toBe('fulfilled');
		expect(write.status).toBe('rejected');
		expect(keycloak).toHaveBeenCalledOnce();
		expect(api).toHaveBeenCalledOnce();
	});

	it('keeps newer tokens stored while the old one was being rejected', async () => {
		saveAuthTokens(EXPIRED);
		keycloak.mockImplementation(() => {
			saveAuthTokens(RENEWED);
			return rejectRefresh();
		});

		await send('GET');

		expect(getAuthTokens()).toEqual(RENEWED);
	});

	it('keeps a newer login from another tab that the store has not seen yet', async () => {
		saveAuthTokens(EXPIRED);
		// The layout stays subscribed, so the store keeps its value until a `storage` event arrives
		onTestFinished(userAuthTokens.subscribe(() => {}));
		keycloak.mockImplementation(() => {
			localStorage.setItem('userAuthTokens', JSON.stringify(RENEWED));
			return rejectRefresh();
		});

		await send('GET');

		expect(keycloak).toHaveBeenCalledOnce();
		expect(getAuthTokens()).toEqual(EXPIRED);
		expect(JSON.parse(localStorage.getItem('userAuthTokens')!)).toEqual(RENEWED);

		// A write is not sent, but there is a login, so the error must not ask for one
		const error = await send('POST').catch((reason) => reason);
		expect(error).toMatchObject({ code: 'invalid_grant' });
		expect(error).not.toBeInstanceOf(LoginRequiredError);
		expect(api).toHaveBeenCalledOnce();
	});

	it.each([
		['is not valid JSON', () => '{"refresh_token":"stor'],
		['has no refresh token', () => '{}'],
		[
			'cannot be read',
			() => {
				throw new DOMException('Access is denied', 'SecurityError');
			}
		]
	])('leaves the stored login alone when it %s', async (_, getItem) => {
		saveAuthTokens(EXPIRED);
		onTestFinished(userAuthTokens.subscribe(() => {}));
		const read = vi.spyOn(localStorage, 'getItem').mockImplementation(getItem);
		const write = vi.spyOn(localStorage, 'setItem');
		vi.spyOn(console, 'error').mockImplementation(() => {});
		onTestFinished(() => void vi.restoreAllMocks());

		const response = await send('GET');

		expect(response.status).toBe(200);
		expect(authorization(0)).toBeNull();
		// The error is still the one from Keycloak, and the write is still refused
		await expect(send('POST')).rejects.toMatchObject({ code: 'invalid_grant' });
		expect(api).toHaveBeenCalledOnce();
		expect(read).toHaveBeenCalledTimes(2);
		expect(write).not.toHaveBeenCalled();
	});

	it('handles a rejection after the API answered 401', async () => {
		saveAuthTokens(VALID);
		api.mockResolvedValueOnce(json(401, {}));

		const response = await send('GET');

		expect(response.status).toBe(200);
		expect(authorization(1)).toBeNull();
		expect(getAuthTokens()).toBeNull();
	});

	it('does not resend a write after the API answered 401', async () => {
		saveAuthTokens(VALID);
		api.mockResolvedValue(json(401, {}));

		await expect(send('POST')).rejects.toThrow(LoginRequiredError);

		expect(api).toHaveBeenCalledOnce();
	});
});

describe('wrapFetchWithAuth when the refresh fails for another reason', () => {
	const failures: [string, () => Promise<Response>][] = [
		['401 invalid_client', async () => json(401, { error: 'invalid_client' })],
		['400 invalid_request', async () => json(400, { error: 'invalid_request' })],
		['503 with an HTML body', async () => new Response('<html></html>', { status: 503 })],
		['network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
		['200 without tokens', async () => json(200, {})],
		['200 without a refresh token', async () => json(200, { access_token: 'new' })],
		['200 that is not JSON', async () => new Response('<html></html>')]
	];

	it.each(failures)('%s: keeps the session and sends reads', async (_, answer) => {
		saveAuthTokens(EXPIRED);
		keycloak.mockImplementation(answer);

		const response = await send('GET');

		expect(response.status).toBe(200);
		expect(authorization(0)).toBeNull();
		expect(getAuthTokens()).toEqual(EXPIRED);
	});

	it.each(failures)('%s: does not send writes or ask for a login', async (_, answer) => {
		saveAuthTokens(EXPIRED);
		keycloak.mockImplementation(answer);

		const error = await send('POST').catch((reason) => reason);

		expect(error).toBeInstanceOf(Error);
		expect(error).not.toBeInstanceOf(LoginRequiredError);
		expect(api).not.toHaveBeenCalled();
		expect(getAuthTokens()).toEqual(EXPIRED);
	});
});

describe('wrapFetchWithAuth without a session', () => {
	it('sends reads without a login', async () => {
		await send('GET');

		expect(authorization(0)).toBeNull();
		expect(keycloak).not.toHaveBeenCalled();
	});

	it('never sends writes', async () => {
		await expect(send('POST')).rejects.toThrow(LoginRequiredError);

		expect(api).not.toHaveBeenCalled();
	});
});
