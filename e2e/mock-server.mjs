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

// Products of the user facets. Like the real API, only the requested fields are returned,
// 20 products per page by default, and an empty list is a 404 with a normal JSON body.
const USER_FACET = /^\/facets\/(contributors|editors|photographers)\/e2e-[a-z0-9-]+\.json$/;
const USER_FACET_COUNTS = { contributors: 3, editors: 60, photographers: 0 };

const userFacet = (url) => {
	const count = USER_FACET_COUNTS[USER_FACET.exec(url.pathname)[1]];
	const page = Number(url.searchParams.get('page') ?? 1);
	const pageSize = Number(url.searchParams.get('page_size') ?? 20);
	const fields = url.searchParams.get('fields')?.split(',');

	// Facet lists never contain knowledge panels, which are most of the recorded product
	const { knowledge_panels: _, ...product } = fixture('product-rich').product;
	const products = [];
	for (let n = (page - 1) * pageSize + 1; n <= Math.min(page * pageSize, count); n++) {
		const full = { ...product, code: String(n), product_name: `Product ${n}` };
		products.push(
			fields ? Object.fromEntries(fields.filter((f) => f in full).map((f) => [f, full[f]])) : full
		);
	}
	return { count, page, page_count: products.length, page_size: pageSize, products };
};

// Users whose edited list fails while their other lists load. Only a 404 with a count of 0 and
// no products is an empty list, so each of these differs from it in one way.
const FAILING_EDITOR_LISTS = {
	'e2e-server-error': { status: 503, body: { count: 0, products: [] } },
	'e2e-404-no-list': { status: 404, body: { count: 0 } },
	'e2e-404-no-count': { status: 404, body: { products: [] } },
	'e2e-404-count': { status: 404, body: { count: 3, products: [] } },
	'e2e-404-products': { status: 404, body: { count: 0, products: [{ code: '1' }] } }
};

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
	...Object.entries(FAILING_EDITOR_LISTS).map(([user, { status, body }]) => ({
		match: (url) => url.pathname === `/facets/editors/${user}.json`,
		status,
		body: () => body
	})),
	{
		match: (url) => USER_FACET.test(url.pathname) && userFacet(url).count === 0,
		status: 404,
		body: userFacet
	},
	{
		match: (url) => USER_FACET.test(url.pathname),
		body: userFacet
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
