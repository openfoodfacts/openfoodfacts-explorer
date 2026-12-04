# Explanation: Architecture Overview

This guide explains how **Open Food Facts Explorer** is structured, how requests flow through SvelteKit on the server and in the browser, and how major features fit together.

---

## Tech Stack

| Layer               | Technology                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| **Framework**       | [SvelteKit](https://kit.svelte.dev/) (`@sveltejs/kit` v3) + [Svelte 5](https://svelte.dev/) (runes mode) |
| **Language**        | TypeScript (`strict` / `svelte-check`)                                                                   |
| **Bundler**         | Vite 8 (`vite.config.ts`)                                                                                |
| **Styling & UI**    | Tailwind CSS v4 + DaisyUI v5 + `@iconify-svelte/*` (Material Design Icons)                               |
| **API SDK**         | `@openfoodfacts/openfoodfacts-nodejs` + `openapi-typescript` / `openapi-fetch`                           |
| **Web Components**  | `@openfoodfacts/openfoodfacts-webcomponents` (Lit-based widgets)                                         |
| **i18n**            | `svelte-i18n` + Crowdin (`crowdin.yml`)                                                                  |
| **Maps & Charts**   | Leaflet + `leaflet.markercluster`, Vega / Vega-Lite, Cytoscape                                           |
| **Observability**   | `@sentry/sveltekit`, `@opentelemetry/api`, `Server-Timing`, Matomo                                       |
| **Package Manager** | `pnpm` (Node `>=22.17.0 <27`)                                                                            |

---

## Repository Layout

```text
openfoodfacts-explorer/
├── docs/                     # Project documentation (you are here)
├── scripts/                  # Build and maintenance helper scripts
├── static/                   # Static assets served at /
├── src/
│   ├── app.css               # Tailwind v4 + custom DaisyUI light/dark themes
│   ├── app.html              # HTML shell (%lang% replaced during SSR)
│   ├── hooks.ts              # Universal hooks (reroute for location prefixes)
│   ├── hooks.server.ts       # Server hooks (Sentry, redirects, locale, security headers, DOMPurify cleanup)
│   ├── hooks.client.ts       # Client hooks (Sentry client init)
│   ├── instrumentation.server.ts # Server-side Sentry initialization
│   ├── params.ts             # SvelteKit route parameter matchers
│   ├── service-worker/       # PWA service worker (offline/asset caching)
│   ├── lib/
│   │   ├── api/              # Typed API clients, OpenAPI schemas, taxonomy & error helpers
│   │   ├── api.ts            # Top-level SDK factories (Robotoff, Keycloak, re-exports)
│   │   ├── auth/             # Auth helpers (logout flow)
│   │   ├── barcodes/         # GS1 prefix & barcode validation utilities
│   │   ├── canonical/        # SEO canonical URL strategies (product, facet)
│   │   ├── i18n/             # svelte-i18n runtime, locale resolution, message catalogs
│   │   ├── knowledgepanels/  # Knowledge Panel recursive renderer & tree validator
│   │   ├── map/              # Leaflet map helpers
│   │   ├── matomo/           # Matomo analytics integration
│   │   ├── search/           # Search query builders (Lucene, facets)
│   │   ├── server/           # Server-only modules (Query API, AsyncLocalStorage locale, ServerTiming)
│   │   ├── stores/           # Persisted and context Svelte stores (auth, preferences, compare, etc.)
│   │   ├── types/            # Shared TypeScript definitions and SDK overrides
│   │   ├── ui/               # Reusable UI components, inputs, image dialogs, edit steps
│   │   ├── utils/            # CSV export, image editing, field focus, Web Share
│   │   ├── const.ts          # Environment-derived URLs and global constants
│   │   ├── flavor.ts         # Multi-project flavor metadata (food, beauty, petfood, product)
│   │   ├── paths.ts          # Location-aware resolve() and resolveForUrl() helpers
│   │   ├── settings.ts       # User preferences store & schema migrations
│   │   └── url-location.ts   # /{country}-{language} parsing and stripping
│   └── routes/               # SvelteKit file-based routes
└── vite.config.ts            # Adapter selection (Vercel/Node), CSP, Sentry, static copy
```

---

## Request & Rendering Lifecycle

Every HTTP request to Explorer passes through a well-defined SvelteKit pipeline before reaching a page component:

```mermaid
sequenceDiagram
    participant Browser
    participant Kit as SvelteKit
    participant HooksTS as src/hooks.ts (reroute)
    participant HooksServer as src/hooks.server.ts (handle)
    participant Layout as +layout.ts / +layout.svelte
    participant Page as Route (+page.ts / +page.server.ts)

    Browser->>Kit: GET /fr-fr/products/3017620422003
    Kit->>HooksTS: reroute({ url })
    HooksTS-->>Kit: Strip /fr-fr -> /products/3017620422003
    Kit->>Kit: Match route using the stripped path
    Kit->>HooksServer: Invoke handle
    HooksServer->>HooksServer: Sentry handle + locationRedirect check
    Note over HooksServer: Unprefixed paths (except allowlist)<br/>307 redirect to /world-{lang}/...
    HooksServer->>HooksServer: withRequestLocale(lang) via AsyncLocalStorage
    HooksServer->>Page: Run load() with handleFetch (Server-Timing)
    Page-->>HooksServer: Page data
    HooksServer->>Layout: Render +layout.svelte + +page.svelte
    HooksServer->>HooksServer: Replace %lang%, set security headers, clearWindow()
    HooksServer-->>Kit: SSR HTML response
    Kit-->>Browser: SSR HTML response
    Browser->>Layout: Hydrate + onMount (Matomo, webcomponents, prefs migration)
```

### Key Lifecycle Details

1. **Location Redirects (`src/lib/server/location-redirect.ts`)**:
   All content routes use a leading `/{country}-{language}` segment (e.g., `/world-en`, `/fr-fr`). If a visitor hits a legacy unprefixed path like `/products/3017620422003`, `locationRedirect()` issues a `307` redirect to `/world-{lang}/products/3017620422003` based on `Accept-Language`. Static assets, `/health`, `/site.webmanifest`, and OAuth callbacks are allowlisted and never prefixed.
2. **Route Matching (`src/hooks.ts`)**:
   `reroute()` calls `stripUrlLocation(url.pathname)` so SvelteKit matches `/fr-fr/products/123` against `src/routes/products/[barcode]/+page.svelte` without duplicating route folders under a `[location]` param.
3. **Request-Scoped SSR Locale (`src/lib/server/request-locale.ts`)**:
   Node.js handles concurrent SSR requests in the same process. To prevent locale bleed between users, `withRequestLocale()` stores the active language in Node's `AsyncLocalStorage` and preloads the required `svelte-i18n` JSON catalogs before rendering.
4. **Security & Memory Cleanup (`src/hooks.server.ts`)**:
   - Sets `referrer-policy: strict-origin-when-cross-origin`, `x-content-type-options: nosniff`, and `permissions-policy: camera=(self), microphone=()`.
   - Calls `clearWindow()` from `isomorphic-dompurify` after every SSR response to prevent `jsdom` window objects from leaking memory across requests.
   - Records `Server-Timing` headers in development (`dev`) for `handleFetch` internal/external calls and total request duration.

---

## Route Map

| Route                               | Purpose                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| `/`                                 | Home page with search bar, quick actions, and discovery links      |
| `/search`                           | Full-text + faceted product search, sorting, and CSV export        |
| `/products/[barcode]`               | Product detail page (scores, Knowledge Panels, Prices, Folksonomy) |
| `/products/[barcode]/edit`          | Multi-step product editor (`src/lib/ui/edit-product-steps/`)       |
| `/product/[barcode]/[...slug]`      | Legacy Product Opener URL compatibility redirect                   |
| `/facets` & `/facets/[facet]`       | Browse taxonomies (categories, brands, labels, countries map)      |
| `/folksonomy` & `/folksonomy/[key]` | Explore community Folksonomy keys and values                       |
| `/compare` & `/compare/shared`      | Side-by-side product comparison and shareable comparison URLs      |
| `/scan`                             | Camera barcode scanner (`barcode-detector` / `zxing-wasm`)         |
| `/dashboard`                        | Contributor dashboard (Quality Errors, Open Prices stats)          |
| `/explore`                          | Curated exploration views                                          |
| `/users/[user]`                     | Contributor profile and activity                                   |
| `/settings`                         | Language, country, theme, score weights, and build metadata        |
| `/oauth/login` & `/oauth/logout`    | Keycloak PKCE authentication and callback handlers                 |
| `/health`                           | JSON healthcheck (`{ "status": "up" }`) for Docker/infra           |

---

## Multi-Flavor Architecture

Open Food Facts operates four sibling databases. Explorer supports all four through `src/lib/flavor.ts` (`WEBSITE_FLAVORS`) and `BACKEND_DOMAINS` in `src/lib/const.ts`:

| Flavor    | Alias  | Project Name        | Default Domain          | NutriPatrol `flavor` |
| --------- | ------ | ------------------- | ----------------------- | -------------------- |
| `food`    | `off`  | Open Food Facts     | `openfoodfacts.org`     | `off`                |
| `beauty`  | `obf`  | Open Beauty Facts   | `openbeautyfacts.org`   | `obf`                |
| `petfood` | `opff` | Open Pet Food Facts | `openpetfoodfacts.org`  | `opff`               |
| `product` | `opf`  | Open Products Facts | `openproductsfacts.org` | `opf`                |

The root layout (`src/routes/+layout.svelte`) reads the `?flavor=` query parameter via `getWebsiteFlavorFromParam()` and stores it in a Svelte context (`createWebsiteCtx()`), allowing components to adapt external links, reporting URLs, and branding.

---

## Key Architectural Subsystems

### Knowledge Panels (`src/lib/knowledgepanels/`)

Product pages render structured server-driven UI cards called **Knowledge Panels** returned by the Open Food Facts v3 API:

- `Panels.svelte` filters root panels and builds section navigation. Before rendering, it uses `validatePanelTree()` to reject cycles and trees that exceed the panel count limit. Missing panel references are logged and do not invalidate the tree on their own.
- `Panel.svelte`, `PanelGroup.svelte`, `Element.svelte`, `TextElement.svelte`, `Table.svelte`, `Map.svelte`, and `Action.svelte` recursively render panel elements.
- `ExternalPanels.svelte` integrates third-party knowledge panels from `src/lib/api/externalSources.ts`.

### Product Editing (`src/lib/ui/edit-product-steps/`)

Product editing is broken into modular step components (`BasicInfoStep`, `ProductTypeStep`, `IngredientsStep`, `NutritionStep`, `PackagingStep`, `OriginTraceabilityStep`, `ImagesStep`, `LanguagesStep`, `ScoreCalculationStep`, `CommentStep`). Nutrition parsing and unit conversion logic live in `nutrition.ts` with accompanying unit tests (`nutrition.test.ts`).

### Service Worker & PWA (`src/service-worker/index.ts`)

Explorer ships a SvelteKit service worker that uses a versioned cache (`cache-${version}`) and clears old caches on `activate`. Only network-first build asset requests use the three-second timeout (`NETWORK_TIMEOUT_MS = 3000`) and fall back to a cached response if the fetch fails and a cached copy exists. Requests to `static.openfoodfacts.org` use cache-first fetching without the timeout. Page navigations and API requests are not handled by these caching strategies. Web app metadata is served dynamically from `src/routes/site.webmanifest/+server.ts`.
