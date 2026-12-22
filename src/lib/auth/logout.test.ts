import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/analytics.js', () => ({ trackOffEvent: vi.fn() }));
vi.mock('#lib/stores/auth.js', () => ({ clearAuthTokens: vi.fn() }));
vi.mock('#lib/api.js', () => ({
	createKeycloakApi: () => ({
		logoutUrl: ({ state }: { state: string }) => `https://auth.example.org/logout?state=${state}`
	})
}));

import { trackOffEvent } from '#lib/analytics.js';
import { clearAuthTokens } from '#lib/stores/auth.js';
import { completeLogout, startLogout } from './logout';

const storedValues = new Map<string, string>();

const sessionStorageMock = {
	getItem: (key: string) => storedValues.get(key) ?? null,
	setItem: (key: string, value: string) => storedValues.set(key, value),
	removeItem: (key: string) => storedValues.delete(key)
};

describe('completeLogout', () => {
	beforeEach(() => {
		storedValues.clear();
		vi.clearAllMocks();
		vi.stubGlobal('sessionStorage', sessionStorageMock);
		vi.stubGlobal('window', { location: { origin: 'https://explorer.example.org' } });
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('clears tokens and records success for a matching state', () => {
		sessionStorageMock.setItem('logoutState', 'expected-state');

		completeLogout('expected-state');

		expect(clearAuthTokens).toHaveBeenCalledOnce();
		expect(trackOffEvent).toHaveBeenCalledOnce();
		expect(trackOffEvent).toHaveBeenCalledWith('account', 'logout_succeeded');
		expect(sessionStorageMock.getItem('logoutState')).toBeNull();
	});

	it('throws when the callback state is missing without clearing tokens', () => {
		sessionStorageMock.setItem('logoutState', 'expected-state');

		expect(() => completeLogout(null)).toThrow('Logout callback state validation failed');
		expect(clearAuthTokens).not.toHaveBeenCalled();
		expect(trackOffEvent).not.toHaveBeenCalled();
		expect(sessionStorageMock.getItem('logoutState')).toBe('expected-state');
	});

	it('throws when the callback state does not match without clearing tokens', () => {
		sessionStorageMock.setItem('logoutState', 'expected-state');

		expect(() => completeLogout('unexpected-state')).toThrow(
			'Logout callback state validation failed'
		);
		expect(clearAuthTokens).not.toHaveBeenCalled();
		expect(trackOffEvent).not.toHaveBeenCalled();
		expect(sessionStorageMock.getItem('logoutState')).toBe('expected-state');
	});

	it('rejects reuse of a state after it has been consumed', () => {
		sessionStorageMock.setItem('logoutState', 'one-time-state');

		completeLogout('one-time-state');

		expect(() => completeLogout('one-time-state')).toThrow(
			'Logout callback state validation failed'
		);
		expect(clearAuthTokens).toHaveBeenCalledOnce();
		expect(trackOffEvent).toHaveBeenCalledOnce();
	});

	it.each([
		['/fr-fr/products/3017620422003?x=1', '/fr-fr/products/3017620422003?x=1'],
		['/fr-fr', '/fr-fr'],
		// These pages need an account.
		['/fr-fr/dashboard', '/fr-fr'],
		['/fr-fr/loginrequired?redirect=%2Ffr-fr%2Fdashboard', '/fr-fr'],
		['/fr-fr/products/3017620422003/edit', '/fr-fr/products/3017620422003'],
		// A used callback URL fails when it is opened again.
		['/oauth/logout/callback?state=used', '/'],
		['/oauth/login/callback?code=used&state=used', '/']
	])('after logging out from %s returns to %s', (from, expected) => {
		const origin = 'https://explorer.example.org';
		const assign = vi.fn();
		vi.stubGlobal('window', { location: { origin, href: origin + from, assign } });

		startLogout();
		const state = new URL(assign.mock.calls[0][0]).searchParams.get('state');

		expect(completeLogout(state)).toBe(expected);
		expect(sessionStorageMock.getItem('logoutRedirect')).toBeNull();
	});

	it.each([null, '//evil.example'])('returns to the home page when %s was stored', (stored) => {
		sessionStorageMock.setItem('logoutState', 'expected-state');
		if (stored) sessionStorageMock.setItem('logoutRedirect', stored);

		expect(completeLogout('expected-state')).toBe('/');
	});
});
