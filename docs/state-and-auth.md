# Explanation: State Management, Preferences & Authentication

Explorer manages client state with Svelte stores (`src/lib/stores/`), `localStorage`-persisted preferences (`src/lib/settings.ts`), and Keycloak OAuth 2.0 with PKCE.

---

## Authentication: Keycloak OAuth 2.0 + PKCE

Explorer uses **OAuth 2.0 Authorization Code Flow with PKCE** against Open Food Facts' Keycloak server (`PUBLIC_AUTH_BASE_URL`, realm `PUBLIC_KEYCLOAK_REALM`, client ID `PUBLIC_AUTH_PKCE_ID`).

```mermaid
sequenceDiagram
    participant User
    participant LoginRoute as /oauth/login (+page.ts, ssr=false)
    participant Keycloak as Keycloak IdP
    participant Callback as /oauth/login/callback
    participant AuthStore as src/lib/stores/auth.ts

    User->>LoginRoute: Clicks Sign In
    LoginRoute->>LoginRoute: Generate 32-byte verifier + S256 challenge + state
    LoginRoute->>LoginRoute: Store verifier & authState in localStorage
    LoginRoute->>Keycloak: Redirect to authorization endpoint
    Keycloak-->>Callback: Redirect with ?code=...&state=...
    Callback->>Callback: Verify state & exchange code + verifier for tokens
    Callback->>AuthStore: saveAuthTokens(tokens)
    AuthStore-->>User: Redirect back to safe origin path
```

### Key Auth Details

- **Client-Only Login Initiation**: `src/routes/oauth/login/+page.ts` sets `export const ssr = false` because PKCE uses `crypto.getRandomValues`, `crypto.subtle.digest`, and `localStorage`.
- **Unprefixed Callback URLs**: Keycloak allowlists exact callback URLs without a `/{country}-{language}` prefix:
  - `/oauth/login/callback`
  - `/oauth/logout/callback`
    These are defined in `src/lib/const.ts` using SvelteKit's `$app/paths` `resolve` and excluded from `locationRedirect` in `src/lib/server/location-redirect.ts`.
- **Safe Redirect Validation**: Redirect targets after login/logout are sanitized via `getSafeRedirectUrl()` (`src/lib/utils.js`) to prevent open-redirect vulnerabilities.

### Token Storage & Refresh Deduplication (`src/lib/stores/auth.ts`)

- Tokens (`access_token`, `refresh_token`, `id_token`) are persisted in `localStorage` via `userAuthTokens`.
- `isTokenExpired()` checks JWT expiration (`decodeJwt` from `jose`) with a safety buffer (`CLOCK_SKEW_SECONDS = 30` / default 60s buffer).
- **`ensureValidToken(url)`** implements **promise deduplication** using a module-level `refreshPromise`: when concurrent API requests in the same browser context need a refresh, they share one `refreshTokens()` call and await the same promise. Separate tabs may refresh independently and can still race.

---

## Svelte Stores (`src/lib/stores/`)

| Store / Module        | Persistence             | Purpose                                                                                                |
| --------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `auth.ts`             | `localStorage`          | `userAuthTokens`, `ensureValidToken`, `wrapFetchWithAuth`                                              |
| `user.ts`             | Derived / Memory        | `userInfo` decoded from ID/access token                                                                |
| `preferencesStore.ts` | `localStorage`          | `personalizedSearch` (food attribute weights & `classifyProductsEnabled`)                              |
| `compareStore.ts`     | `localStorage`          | List of barcodes selected for `/compare`                                                               |
| `calculatorStore.ts`  | `localStorage` / Memory | `calculatorItems` persist under `nutritionCalculatorItems`; only `isCalculatorOpen` is held in memory. |
| `toasts.ts`           | Svelte Context          | Global toast notifications (`setToastCtx` in `+layout.svelte`)                                         |
| `shortcuts.ts`        | Svelte Context          | Keyboard shortcut registry (`Shortcuts.svelte`)                                                        |
| `website.ts`          | Svelte Context          | Active `WebsiteFlavor` (`food`, `beauty`, `petfood`, `product`)                                        |

---

## User Preferences & Migrations (`src/lib/settings.ts`)

General user settings are stored in `preferences` (persisted via `svelte-local-storage-store` under the `'preferences'` key):

- **Locale & Region**: `locale`, `country` (default `'world'`), `currency` (default `'USD'`).
- **Score Weights**: `nutriscoreInfluence`, `ecoscoreInfluence`, `novaGroupInfluence`.
- **UI & Editing**: `editing.expandAllSections`, `displayPricesInSearch`, `productSidebarVisible`, `hideModeratorTools`.
- **Open Prices**: `prices.authToken`.

### Schema Migrations

Whenever `DEFAULT_PREFERENCES` adds, renames, or restructures a field, increment `version` and append an entry to `MIGRATIONS` in `src/lib/settings.ts`.

On app startup (`+layout.svelte` `onMount`), `runPreferencesMigrations()` checks `prefs.version`, runs any pending `upgrade(prefs)` functions sequentially, and saves the updated object back to `localStorage`. Always write migrations to be idempotent and defensive against missing nested keys.
