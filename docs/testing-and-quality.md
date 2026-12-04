# How-to: Testing & Quality Gates

Explorer enforces strict formatting, linting, type-checking, and build checks before any Pull Request is merged.

---

## Mandatory Pre-PR Validation

Run all five commands locally before opening or updating a PR:

```bash
pnpm format
pnpm lint
pnpm check
pnpm test
pnpm build
```

| Command       | Tool(s)                                                            | What It Verifies                                                 |
| ------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `pnpm format` | Prettier (`prettier-plugin-svelte`, `prettier-plugin-tailwindcss`) | Code formatting & Tailwind class ordering                        |
| `pnpm lint`   | `prettier --check .` + `eslint .`                                  | Formatting, TypeScript rules, Svelte rules, `#lib/paths.js` rule |
| `pnpm check`  | `svelte-kit sync` + `svelte-check`                                 | TypeScript & Svelte template type-checking across all routes     |
| `pnpm test`   | `vitest run --passWithNoTests`                                     | All unit tests (`*.test.ts`)                                     |
| `pnpm build`  | `vite build`                                                       | Production SSR + client bundle compilation                       |

> [!NOTE]
> The Husky hook (`.husky/pre-commit`) runs `pnpm run format:changed` on staged files only. Set `HUSKY=0` in CI/Docker installs when git hooks are not needed.

---

## Unit Testing with Vitest

Unit tests are colocated next to the modules they test using the `*.test.ts` naming convention (e.g., `src/lib/url-location.test.ts`, `src/lib/api/product.test.ts`, `src/lib/knowledgepanels/validatePanelTree.test.ts`).

### Writing Good Unit Tests

- **Keep tests fast and offline**: External network calls are blocked in many CI/sandbox environments. Test pure functions (parsers, validators, canonical builders, nutrition math, store reducers) or pass mocked `fetch` implementations into API factories.
- **Test edge cases explicitly**: Include invalid barcodes, missing locale fallbacks, cyclic panel trees, and malformed query parameters.
- **Run a single test file** during development:
  ```bash
  pnpm vitest run src/lib/url-location.test.ts
  ```

---

## Manual Verification Checklist

Automated unit coverage is still growing, so always supplement `pnpm test` with manual checks in `pnpm dev` (or `pnpm preview`):

1. **Navigation & Location Prefix**: Verify links preserve `/{country}-{language}` and legacy unprefixed URLs redirect cleanly.
2. **Search & Facets**: Test keyword search, facet filtering, and sorting on `/search`.
3. **Product Page**: Open a product (e.g., `/world-en/products/3017620422003`) and check scores, Knowledge Panels, and responsive layout on mobile + desktop viewports.
4. **Settings & Theme**: Toggle Light/Dark theme and language/country in `/settings` and verify persistence across reloads.
5. **Console & Warnings**: Confirm zero new browser console errors or Svelte reactivity warnings (`binding_property_non_reactive`).
6. **Visual Changes**: Capture before/after screenshots for the PR description.
