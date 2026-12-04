# How-to: Engineering Best Practices

This guide collects the day-to-day coding conventions, Svelte 5 patterns, security rules, and architectural guardrails used across Open Food Facts Explorer.

---

## 1. Svelte 5 Runes & Reactivity

Explorer uses **Svelte 5** in runes mode (`$state`, `$derived`, `$effect`, `$props`, `$bindable`).

### Avoiding `binding_property_non_reactive`

In Svelte 5, a child binding like `bind:packagings={product.packagings}` works when the passed object has reactive properties, such as a plain object created with `$state()`. Binding to a property of a non-reactive object can emit `binding_property_non_reactive`. Declaring the prop with `$bindable()` allows the prop itself to be bound; it does not change whether the object’s properties are reactive.

**Fix patterns for non-reactive objects:**

1. **Pass the whole object** as `$bindable()` when a child needs multiple sub-properties, and reassign on mutation:
   ```ts
   product = { ...product, packagings: newPackagings };
   ```
2. **Controlled `value` + `oninput`** for native elements or dynamic keys:
   ```svelte
   <textarea
   	value={product[`key_${dynamic}`] ?? ''}
   	oninput={(e) => {
   		product = { ...product, [`key_${dynamic}`]: e.currentTarget.value };
   	}}></textarea>
   ```

### Prefer `$derived` Over `$effect` for Derived State

Use `$derived` / `$derived.by` for computed values instead of synchronizing state with `$effect`. Reserve `$effect` for genuine side effects (DOM measurements, logging, third-party widget updates).

---

## 2. Imports & TypeScript

- **Use `#lib/*` subpath imports**: `package.json` defines `#lib` → `./src/lib/index.js` and `#lib/*` → `./src/lib/*`. Prefer `#lib/...` over deep relative paths (`../../../lib/...`).
- **Always use `#lib/paths.js` for navigation**: Import `resolve` and `resolveForUrl` from `#lib/paths.js` so `/{country}-{language}` prefixes are preserved. ESLint’s `no-restricted-imports` rule also applies to fixed OAuth callback URLs. When those callbacks need `resolve` from `$app/paths` to keep their registered URLs unprefixed, use a scoped suppression as shown in [`src/lib/const.ts`](../src/lib/const.ts).
- **No `any`**: `@typescript-eslint/no-explicit-any` is set to `'error'` in `eslint.config.mjs`. Use `unknown` with type narrowing or proper interfaces.
- **Unused variables**: Name intentionally unused parameters or variables exactly `_` (`varsIgnorePattern: '^_$'`, `argsIgnorePattern: '^_$'`). Names such as `_value` are still checked.

---

## 3. SSR Safety & Isolation

Because the Node adapter serves concurrent users from a single process:

- **Never store per-request state in module-level variables** on the server.
  - Per-request locale is isolated with `AsyncLocalStorage` (`src/lib/server/request-locale.ts`) and read via `serverStore()` in `src/lib/i18n/index.ts`.
  - Per-request timing is attached to `event.locals.timing` (`src/lib/server/timing.ts`).
- **Guard browser-only APIs** (`window`, `localStorage`, `document`) with `browser` from `$app/env` or place them inside `onMount()`.
- **Lazy-load heavy client-only libraries**: `@openfoodfacts/openfoodfacts-webcomponents` and `#lib/matomo/index.js` are dynamically imported inside `onMount()` in `src/routes/+layout.svelte` so they do not bloat SSR or initial JS bundles.

---

## 4. Security & Sanitization

- **Content Security Policy (CSP)**: Configured in `vite.config.ts` (`object-src: none`, `frame-ancestors: none`, explicit `img-src` allowlist for OFF domains, OpenStreetMap tiles, etc.). If you add a new external image host or script, update `vite.config.ts` intentionally and document why.
- **HTML Sanitization (`isomorphic-dompurify`)**: Always sanitize untrusted HTML (e.g., external knowledge panels, user-generated markdown/HTML). Note that `src/hooks.server.ts` calls `clearWindow()` after every SSR render to prevent `jsdom` memory leaks.
- **Open Redirect Protection**: Validate redirect targets with `getSafeRedirectUrl()` (`src/lib/utils.js`) before calling `goto()` or `redirect()`.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1dcfba511d6ef029ac63252ddb0e5fef4955d7930e95ba7f7309b1dc77d47cad -->

- **HTTP Basic Auth URLs**: Use `wrapFetchWithCredentials()` (`src/lib/api/utils.ts`) only when both the username and password are nonempty and contain only ASCII letters (`A–Z`, `a–z`). For credentials outside that restriction, make the request on the server with a credential-free URL and an explicit `Authorization: Basic …` header passed to `fetch()`. Keep those credentials in server-only configuration.

<!-- /coderabbit-ai-generated:v1 -->

---

## 5. UI, Design System & Accessibility

See **[DESIGN.md](DESIGN.md)** for full component patterns. Key rules:

- **Semantic Tokens Only**: Use DaisyUI semantic classes (`bg-base-100`, `text-base-content`, `btn-primary`) — never hardcode hex colors, so light and dark themes work automatically.
- **Button Hierarchy**: Use the lowest-emphasis button that fits (`btn-primary` > `btn-secondary` > `btn-outline` > `btn-soft` > `btn-ghost`).
- **Accessible Icon Buttons**: Always include `aria-label` on icon-only buttons (`btn-circle`, `btn-square`) and `aria-hidden="true"` on decorative icons.
- **Modals & Alerts**: Use `role="alert"` and `aria-live="polite"` on dynamic toast/alert banners.

---

## 6. Internationalization (i18n) Hygiene

- Every user-facing string must go through `$_('key', { default: 'Fallback text' })`.
- Always add new keys to `src/lib/i18n/messages/en-US.json` first.
- Never concatenate translated fragments; use ICU interpolation (`{count}`, `{name}`) so translators can reorder words naturally across languages.
