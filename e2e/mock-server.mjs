// Static fixture server standing in for the Open Food Facts APIs.
// Every PUBLIC_*_URL variable points here, so tests never touch the network.
//
// It only serves what the *server-rendered* pages fetch (SvelteKit `load` runs in the Node
// process, which Playwright can't intercept), and the Keycloak login. Other calls made from the
// browser are stubbed per test with `page.route()` instead, which keeps tests isolated when they
// run in parallel.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const PORT = Number(process.env.MOCK_PORT ?? 4010);

const fixture = (name) =>
	JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

const KEYCLOAK_PATH = '/realms/e2e/protocol/openid-connect';
const REFRESH_TOKENS = ['e2e-accepted-refresh-token', 'e2e-renewed-refresh-token'];

/** Unsigned JWT: the app only decodes the claims, it never verifies the signature. */
const fakeJwt = (claims) =>
	['{"alg":"none"}', JSON.stringify(claims), 'signature']
		.map((part) => Buffer.from(part).toString('base64url'))
		.join('.');

// The logins that wait for their code to be exchanged, by code
const logins = new Map();

/** The login page: logging in sends the browser back with a code for this login only. */
function loginPage(query) {
	const code = randomUUID();
	const redirectUri = query.get('redirect_uri');
	const challenge = query.get('code_challenge');
	if (!redirectUri || !challenge || query.get('code_challenge_method') !== 'S256') return null;

	logins.set(code, { challenge, redirectUri });
	const callback = new URLSearchParams({ state: query.get('state') ?? '', code });
	return `<a href="${redirectUri}?${callback.toString().replace('&', '&amp;')}">Log in</a>`;
}

/** Like Keycloak, accepts a code once, and only with the PKCE verifier of its own login. */
function acceptsGrant(form) {
	if (form.get('grant_type') === 'refresh_token') {
		return REFRESH_TOKENS.includes(form.get('refresh_token'));
	}
	const code = form.get('code');
	const login = form.get('grant_type') === 'authorization_code' ? logins.get(code) : undefined;
	logins.delete(code);
	const challenge = createHash('sha256')
		.update(form.get('code_verifier') ?? '')
		.digest('base64url');
	return login?.challenge === challenge && login.redirectUri === form.get('redirect_uri');
}

/** Answers a request for Keycloak as [status, content type, body]. */
function keycloak(method, url, body) {
	const json = (status, value) => [status, 'application/json', JSON.stringify(value)];
	const endpoint = `${method} ${url.pathname.slice(KEYCLOAK_PATH.length)}`;
	if (endpoint === 'GET /auth') {
		const page = loginPage(url.searchParams);
		return page ? [200, 'text/html', page] : json(400, { error: 'invalid_request' });
	}
	if (endpoint !== 'POST /token') return json(405, { error: 'HTTP 405 Method Not Allowed' });
	if (!acceptsGrant(new URLSearchParams(body))) return json(400, { error: 'invalid_grant' });
	return json(200, {
		access_token: fakeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 }),
		refresh_token: 'e2e-renewed-refresh-token',
		id_token: fakeJwt({ preferred_username: 'e2e-tester', email: 'e2e-tester@example.com' }),
		expires_in: 3600,
		refresh_expires_in: 3600,
		token_type: 'Bearer'
	});
}

// Route table: first match wins. Barcodes select the fixture.
const routes = [
	{
		match: (url) => url.pathname === '/api/v3/product/3017620422003',
		body: () => fixture('product-rich')
	},
	{
		match: (url) => url.pathname === '/api/v3/product/2000000000008',
		body: () => fixture('product-sparse')
	},
	{
		// The real API normalizes 12 and 14 digit barcodes to 13 digits, and says so in a warning
		match: (url) => /^\/api\/v3\/product\/(049000006346|02000000000008)$/.test(url.pathname),
		body: (url) => {
			const code = url.pathname.split('/').at(-1).padStart(14, '0').slice(1);
			const sparse = fixture('product-sparse');
			return {
				...sparse,
				code,
				product: { ...sparse.product, code, _id: code },
				status: 'success_with_warnings',
				errors: [],
				warnings: [
					{
						field: { id: 'code', value: code },
						impact: { id: 'none', name: 'None', lc_name: 'None' },
						message: { id: 'different_normalized_product_code', name: '', lc_name: '' }
					}
				]
			};
		}
	},
	{
		match: (url) => url.pathname.startsWith('/api/v3/product/'),
		// The real API answers 404 for unknown barcodes
		status: 404,
		body: () => fixture('product-not-found')
	},
	{
		match: (url) => url.pathname.startsWith('/search') || url.pathname.startsWith('/cgi/search'),
		body: () => ({ hits: [], count: 0, page: 1, page_count: 0, page_size: 24 })
	}
];

const server = createServer(async (req, res) => {
	const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

	// Allow the browser to call the mock directly (cross-origin from the app).
	res.setHeader('access-control-allow-origin', '*');
	res.setHeader('access-control-allow-headers', '*');
	res.setHeader('access-control-allow-methods', '*');
	if (req.method === 'OPTIONS') {
		res.writeHead(204).end();
		return;
	}

	// A page that is left while it sends a request aborts it, which must not stop the server
	const body = Buffer.concat(await req.toArray().catch(() => [])).toString();
	if (url.pathname.startsWith(KEYCLOAK_PATH)) {
		const [status, type, answer] = keycloak(req.method, url, body);
		res.writeHead(status, { 'content-type': type }).end(answer);
		return;
	}

	const route = routes.find((r) => r.match(url));
	if (!route) {
		// Strip line breaks so a crafted request cannot forge log entries
		const unhandled = `${req.method} ${url.pathname}${url.search}`.replace(/[\r\n]/g, '');
		console.log(`[mock] unhandled ${unhandled}`);
	}

	res.setHeader('content-type', 'application/json');
	res.writeHead(route?.status ?? 200).end(JSON.stringify(route ? route.body(url) : {}));
});

server.listen(PORT, () => console.log(`[mock] listening on :${PORT}`));
