# Reference: API Integration & Data Layer

Explorer is a thin, responsive frontend over the Open Food Facts ecosystem. It does not maintain its own product database; instead, it aggregates data from multiple Open Food Facts microservices.

---

## Ecosystem Architecture

```mermaid
flowchart LR
    Explorer["Explorer (SvelteKit)"]
    OFF["Product Opener API v3<br/>(PUBLIC_OFF_BASE_URL)"]
    Search["Search-a-licious<br/>(PUBLIC_SEARCH_BASE_URL)"]
    Query["Query Service<br/>(PUBLIC_QUERY_BASE_URL)"]
    Robotoff["Robotoff AI<br/>(PUBLIC_ROBOTOFF_URL)"]
    Folksonomy["Folksonomy Engine<br/>(PUBLIC_FOLKSONOMY_API_URL)"]
    Prices["Open Prices<br/>(PUBLIC_PRICES_API_URL)"]
    Auth["Keycloak OAuth<br/>(PUBLIC_AUTH_BASE_URL)"]
    NutriPatrol["NutriPatrol<br/>(PUBLIC_NUTRIPATROL_URL)"]

    Explorer -->|"Products, Edit, Auth"| OFF
    Explorer -->|"Full-text & Facet Search"| Search
    Explorer -->|"SSR Facet Overviews"| Query
    Explorer -->|"Insights & Questions"| Robotoff
    Explorer -->|"Custom Key/Value Tags"| Folksonomy
    Explorer -->|"Product Prices & Maps"| Prices
    Explorer -->|"PKCE Login / Tokens"| Auth
    Explorer -->|"Report Products/Images"| NutriPatrol
```

---

## SDK & Client Factories

Most backend communication uses [`@openfoodfacts/openfoodfacts-nodejs`](https://github.com/openfoodfacts/openfoodfacts-js) wrapped in factory functions so every call receives SvelteKit's `fetch` (for SSR cookie/timing forwarding) and appropriate auth/credential wrappers.

| Service         | Factory / Module                                            | Notes                                                                       |
| --------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Products v3** | `createProductsApi(fetch)` in `src/lib/api/product.ts`      | Uses `wrapFetchWithAuth(fetch)` to attach Bearer tokens when logged in.     |
| **Search**      | `createSearchApi(fetch)` in `src/lib/api/search.ts`         | Uses `wrapFetchWithCredentials(fetch, url)` for Basic Auth staging support. |
| **Robotoff**    | `createRobotoffApi(fetch)` in `src/lib/api.ts`              | Uses `wrapFetchWithCredentials(fetch, url)`.                                |
| **Folksonomy**  | `createFolksonomyApi(fetch)` in `src/lib/api/folksonomy.ts` | Uses `wrapFetchWithAuth(fetch)`.                                            |
| **Open Prices** | `createPricesApi(fetch)` in `src/lib/api/prices.ts`         | Reads `preferences.prices.authToken` when configured.                       |
| **Keycloak**    | `createKeycloakApi(fetch, url)` in `src/lib/api.ts`         | Handles PKCE authorization URLs, token exchange, and refresh.               |
| **Taxonomies**  | `src/lib/api/taxonomy/api.ts`                               | Fetches and caches taxonomy trees (`hierarchy.ts`).                         |
| **Query (SSR)** | `src/lib/server/query-facets.ts`, `query-facet-products.ts` | Server-side facet overview queries via `PUBLIC_QUERY_BASE_URL`.             |

### Passing SvelteKit's `fetch`

Always pass the `fetch` function provided by SvelteKit's `load({ fetch })` into API factories rather than global `window.fetch`:

```ts
// In +page.ts
import type { PageLoad } from './$types';
import { createProductsApi } from '#lib/api.js';

export const load: PageLoad = async ({ params, fetch }) => {
	const productsApi = createProductsApi(fetch);
	const { data, error: apiError } = await productsApi.getProductV3(params.barcode, {
		product_type: 'all',
		fields: ['all', 'knowledge_panels']
	});
	// ...
};
```

This ensures:

- Server-side `load` calls are instrumented by `handleFetch` (`Server-Timing` in dev).
- Relative requests and cookies behave consistently across SSR and CSR.

---

## OpenAPI Type Generation

For services with OpenAPI schemas (Folksonomy and Open Prices), TypeScript definitions are generated directly from upstream schemas:

```bash
# Regenerate Folksonomy types (src/lib/api/folksonomy.d.ts)
pnpm run api:folksonomy

# Regenerate Open Prices types (src/lib/api/prices.d.ts)
pnpm run api:prices

# Regenerate both
pnpm run api
```

---

## Credential & Token Wrappers

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0afc2a140e1b10e5d21c49e64dce988a50074386b6b15e8a63116e16486e988c -->

1. **`wrapFetchWithCredentials(fetch, url)` (`src/lib/api/utils.ts`)**:
   Staging environments (`*.openfoodfacts.net`) sometimes require HTTP Basic Auth embedded in the env URL (e.g., `https://off:off@search.openfoodfacts.net`). Because browsers forbid credentials in `fetch()` URLs, this helper strips `username`/`password` from the URL and injects an `Authorization: Basic ...` header. The helper adds the header only when both the username and password are nonempty. Each must contain only ASCII letters (`A–Z`, `a–z`), as checked by `ALLOWED_CREDENTIALS_REGEX`.
2. **`wrapFetchWithAuth(fetch)` (`src/lib/stores/auth.ts`)**:
   When a user is logged in, automatically ensures a valid access token via `ensureValidToken()` (refreshing if needed) and attaches `Authorization: Bearer <token>`. Tokens are stored in the browser’s `localStorage`, which the server cannot access, so requests during the initial server render cannot attach the user’s Bearer token. Fetch data that requires the user’s token in the browser unless server-side authentication is added.

<!-- /coderabbit-ai-generated:v1 -->

---

## Knowledge Panels & External Sources

- **Product Knowledge Panels**: Requested via `fields: ['knowledge_panels']` and `knowledge_panels_client: 'web'` in `src/routes/products/[barcode]/+page.ts`.
- **Contribution History Panel**: Because the server only builds `product_history` for authenticated users, `getProductHistoryPanels()` (`src/lib/api/product.ts`) fetches it client-side after login and merges it into the panel tree with `addHistoryPanel()`.
- **External Sources**: `src/lib/api/externalSources.ts` and `src/lib/knowledgepanels/ExternalPanels.svelte` fetch and display third-party knowledge panels safely.
- **Validation**: `validatePanelTree()` (`src/lib/knowledgepanels/validatePanelTree.ts`) performs preflight validation on panel graphs to prevent broken or cyclic references from crashing the UI.

---

## Local Development & Sandboxed Environments

- **Vite Search Proxy**: `vite.config.ts` proxies `/api/search` to `https://search.openfoodfacts.org` during `pnpm dev` to avoid local CORS issues when needed.
- **Staging Defaults**: `.env.example` points to `*.openfoodfacts.net` staging services by default so local development does not pollute production data.
- **Sandboxed / Offline Environments**: In restricted environments without outbound network access, external API calls to Open Food Facts will fail during SSR/CSR. This is expected — UI, routing, and unit tests can still be developed and validated locally.
