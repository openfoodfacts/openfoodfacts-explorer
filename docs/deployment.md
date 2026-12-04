# Reference: Deployment, Configuration & Observability

Explorer can be deployed either as a **Node.js server** (used in Docker / Open Food Facts infrastructure) or on **Vercel**.

---

## Environment Variables

Copy `.env.example` to `.env` for local development. All `PUBLIC_*` variables are exposed to the browser via `$app/env/public`.

| Variable                    | Default / Example                          | Purpose                                                                              |
| --------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| `PUBLIC_ENVIRONMENT`        | `development`                              | `development` or `staging` displays the non-production banner (`IS_NON_PRODUCTION`). |
| `PUBLIC_OFF_BASE_URL`       | `https://world.openfoodfacts.net`          | Base URL for Product Opener v3 API.                                                  |
| `PUBLIC_SEARCH_BASE_URL`    | `https://search.openfoodfacts.net`         | Base URL for Search-a-licious API.                                                   |
| `PUBLIC_QUERY_BASE_URL`     | `https://query.openfoodfacts.net`          | Optional server-side Query service for supported facet overviews.                    |
| `PUBLIC_FOLKSONOMY_API_URL` | `https://api.folksonomy.openfoodfacts.net` | Folksonomy Engine API base URL.                                                      |
| `PUBLIC_PRICES_API_URL`     | `https://prices.openfoodfacts.net`         | Open Prices API base URL.                                                            |
| `PUBLIC_ROBOTOFF_URL`       | `https://robotoff.openfoodfacts.net`       | Robotoff AI predictions & questions API.                                             |
| `PUBLIC_IMAGES_URL`         | `https://images.openfoodfacts.net`         | Product images CDN host.                                                             |
| `PUBLIC_NUTRIPATROL_URL`    | `https://nutripatrol.openfoodfacts.net`    | Moderation / product & image reporting URL.                                          |
| `PUBLIC_AUTH_BASE_URL`      | `https://auth.openfoodfacts.net`           | Keycloak OAuth base URL.                                                             |
| `PUBLIC_AUTH_PKCE_ID`       | `explorer`                                 | Keycloak OAuth PKCE client ID.                                                       |
| `PUBLIC_KEYCLOAK_REALM`     | `openfoodfacts`                            | Keycloak realm name.                                                                 |
| `SEO_CANONICAL_TARGET`      | `product-opener`                           | `product-opener` (transition) or `explorer` (cutover).                               |
| `ORIGIN`                    | `https://explorer.openfoodfacts.org`       | Required public HTTPS origin when `SEO_CANONICAL_TARGET=explorer`.                   |
| `PUBLIC_SENTRY_DSN`         | _(empty)_                                  | Enables Sentry error & trace reporting on server and client.                         |

### Build-Time Metadata (`vite.config.ts`)

`vite.config.ts` injects three build-time constants via `define`:

- `import.meta.env.PACKAGE_VERSION` (from `package.json`)
- `import.meta.env.BUILD_VERSION` (`GIT_DESCRIBE` env var, then `git describe --tags`; falls back to the package version)
- `import.meta.env.BUILD_COMMIT_SHA` (`GIT_COMMIT_SHA`, then `VERCEL_GIT_COMMIT_SHA`, then `git rev-parse HEAD`; falls back to `unknown`)

Docker builds use these fallbacks when the build arguments are unset and Git metadata is unavailable.

---

## Adapters: Node.js vs. Vercel

`vite.config.ts` automatically selects the SvelteKit adapter:

- If `VERCEL` is present in `process.env`, it uses `@sveltejs/adapter-vercel`.
- Otherwise, it uses `@sveltejs/adapter-node` (outputs to `build/`).

---

## Docker Deployment (`Dockerfile`)

Explorer uses a 4-stage `node:26-alpine3.24` multi-stage build:

1. **`base`**: Enables `corepack` and `pnpm`.
2. **`deps`**: Installs dependencies with `HUSKY=0 pnpm install --frozen-lockfile`.
3. **`build`**: Copies source, accepts `GIT_COMMIT_SHA` and `GIT_DESCRIBE` build args, runs `pnpm run build`, and prunes dev dependencies (`pnpm prune --prod`).
4. **`production`**: Runs as non-root user `node` with `tini`, `curl` (for healthchecks), `NODE_ENV=production`, and `PORT=3000`.

### Healthcheck Endpoint

`GET /health` (`src/routes/health/+server.ts`) returns HTTP `200` with `Cache-Control: no-cache` and:

```json
{ "status": "up" }
```

---

## Observability & Analytics

- **Sentry (`@sentry/sveltekit`)**: Configured in `src/instrumentation.server.ts`, `src/hooks.server.ts`, and `src/hooks.client.ts` whenever `PUBLIC_SENTRY_DSN` is set. Source maps are uploaded during build when Sentry auth is configured.
- **Server-Timing**: In `dev` mode, `src/hooks.server.ts` emits `Server-Timing` headers measuring `fetch-internal`, `fetch-external`, and `total` request duration.
- **Matomo Analytics**: Loaded lazily on the client in `src/routes/+layout.svelte` (`MATOMO_HOST = https://analytics.openfoodfacts.org`, `MATOMO_SITE_ID = 17`).
