# Explanation: Routing, Location Prefixes, SEO & Internationalization

Explorer uses a **location-prefixed URL architecture** so every page encodes both the user's country and language without duplicating SvelteKit route files.

---

## Location-Prefixed URLs (`/{country}-{language}/...`)

Every content page URL begins with a `{country}-{language}` segment defined in `src/lib/url-location.ts`:

- **`country`**: A two-letter ISO 3166-1 alpha-2 country code (e.g., `fr`, `us`, `de`) or `world`.
- **`language`**: An ISO 639-1 language code (or an available locale's language code, 2–3 letters).

**Examples:**

- `/world-en/search` — English, worldwide
- `/fr-fr/products/3017620422003` — French, France
- `/us-es/facets/labels` — Spanish, United States

### How It Works Under the Hood

```text
Incoming URL:  /fr-fr/products/3017620422003
                  │
                  ├─► src/hooks.server.ts: parseUrlLocation() extracts { country: 'FR', language: 'fr' }
                  │   and runs the request inside withRequestLocale('fr', ...)
                  │
                  └─► src/hooks.ts: reroute() calls stripUrlLocation()
                      → SvelteKit matches /products/3017620422003
```

1. **Validation (`parseUrlLocation`)**: Checks the first path segment against `^(world|[a-z]{2})-([a-z]{2,3})$` and validates against `iso-3166-1`, `iso-639-1`, and `availableLocales`.
2. **Legacy Redirects (`locationRedirect` in `src/lib/server/location-redirect.ts`)**: Requests to unprefixed routes (except `/` and allowlisted paths like `/health`, `/site.webmanifest`, `/oauth/login/callback`, `/oauth/logout/callback`, `/_app/*`, `/assets/*`) are redirected with `307` to `/world-{lang}{pathname}{search}`.
3. **Route Stripping (`reroute` in `src/hooks.ts`)**: Strips the valid prefix before SvelteKit resolves the route.

---

## Internal Link Resolution (`#lib/paths.js`)

Because SvelteKit's route definitions do not include the `/{country}-{language}` prefix, calling SvelteKit's built-in `resolve` from `$app/paths` directly would drop the user's active location prefix.

> [!IMPORTANT]
> **Always** import `resolve` or `resolveForUrl` from `#lib/paths.js` instead of `$app/paths`.
> ESLint enforces this via the `no-restricted-imports` rule in `eslint.config.mjs`.

```ts
// In Svelte components or client code (uses current page.url.pathname):
import { resolve } from '#lib/paths.js';

const productHref = resolve('/products/[barcode]', { barcode: '3017620422003' });
// -> "/fr-fr/products/3017620422003"
```

```ts
// In server load functions or utilities with an explicit URL object:
import { resolveForUrl } from '#lib/paths.js';

const href = resolveForUrl(url, '/search');
```

**Sole Exception:** OAuth callback URLs (`/oauth/login/callback`, `/oauth/logout/callback`) must match fixed, unprefixed allowlisted URLs registered in Keycloak, so `src/lib/const.ts` intentionally uses `resolve` from `$app/paths`.

---

## SEO & Canonical URLs (`src/lib/canonical/`)

During the transition from Product Opener (the legacy Perl frontend) to Explorer, canonical `<link rel="canonical">` tags are controlled by `SEO_CANONICAL_TARGET` (`src/lib/canonical/shared.ts`):

| `SEO_CANONICAL_TARGET`     | Behavior                                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `product-opener` (default) | Canonical URLs point to the corresponding Product Opener subdomain (`openerBaseUrl`, mapping `GB` → `UK` to match Product Opener's taxonomy). |
| `explorer`                 | Canonical URLs point to Explorer itself using `ORIGIN` (must be a valid `https://` URL).                                                      |

Pages without a valid location prefix emit no canonical URL. Product and facet canonical helpers live in `src/lib/canonical/product.ts` and `src/lib/canonical/facet.ts`.

---

## Internationalization (`svelte-i18n` & Crowdin)

### Runtime & SSR Isolation (`src/lib/i18n/index.ts`)

- Message catalogs live in `src/lib/i18n/messages/*.json` and are lazy-loaded via `locales.ts`.
- `resolveAvailableLocale()` normalizes underscores to hyphens and falls back gracefully (e.g., `fr-CA` → `fr` → `en`).
- During **SSR**, `svelte-i18n`'s global stores cannot be shared across concurrent requests. `src/lib/i18n/index.ts` wraps `_`, `locale`, `getDateFormatter`, and `getNumberFormatter` with a `serverStore()` that reads the per-request locale from `AsyncLocalStorage` (`src/lib/server/request-locale.ts`).
- During **CSR**, `src/routes/+layout.ts` reads `getLocaleForUrl(url)` and awaits `locale.set()` and `waitLocale()` before rendering.

### Authoring New Strings

1. **Add keys to `src/lib/i18n/messages/en-US.json` first** — this is the source file configured in `crowdin.yml`.
2. **Always provide a `default` fallback** in templates and TypeScript so missing/unloaded keys never render raw key IDs:
   ```svelte
   <span>{$_('product.ingredients.title', { default: 'Ingredients' })}</span>
   ```
3. **Never edit non-English JSON files manually** unless fixing a critical issue — translations are synced automatically every 24 hours from [Crowdin](https://translate.openfoodfacts.org) via `crowdin.yml`.

### Best Practices

- Keep keys hierarchical and descriptive (e.g., `search.filters.brands`, `settings.preferences.language`).
- Use ICU message format for plurals and interpolation rather than string concatenation.
- Pass `lc` (language code, e.g., `getLanguageCode(getLocale())`) to Open Food Facts API calls so product names, tags, and Knowledge Panels are returned in the user's language.
