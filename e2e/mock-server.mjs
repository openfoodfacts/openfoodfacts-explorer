// Static fixture server standing in for the Open Food Facts APIs.
// Every PUBLIC_*_URL variable points here, so tests never touch the network.
//
// It only serves what the *server-rendered* pages fetch (SvelteKit `load` runs in the Node
// process, which Playwright can't intercept). Calls made from the browser are stubbed per test
// with `page.route()` instead, which keeps tests isolated when they run in parallel.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const PORT = Number(process.env.MOCK_PORT ?? 4010);

const fixture = (name) =>
	JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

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
		// Simulates a failed latest-revision lookup (`fields=rev`) while the main product fetch succeeds
		match: (url) =>
			url.pathname === '/api/v3/product/2000000000009' && url.searchParams.get('fields') === 'rev',
		status: 500,
		body: () => ({ status: 'failure' })
	},
	{
		match: (url) => url.pathname === '/api/v3/product/2000000000009',
		body: () => {
			const sparse = fixture('product-sparse');
			return {
				...sparse,
				code: '2000000000009',
				product: { ...sparse.product, code: '2000000000009', _id: '2000000000009' }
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

const server = createServer((req, res) => {
	const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

	// Allow the browser to call the mock directly (cross-origin from the app).
	res.setHeader('access-control-allow-origin', '*');
	res.setHeader('access-control-allow-headers', '*');
	res.setHeader('access-control-allow-methods', '*');
	if (req.method === 'OPTIONS') {
		res.writeHead(204).end();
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
