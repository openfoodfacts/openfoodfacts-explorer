# Tutorial: Your First Contribution

In this hands-on tutorial, you will set up **Open Food Facts Explorer** locally, explore a live product route, make a small UI/i18n change, and run the validation checks before opening a Pull Request.

---

## Prerequisites

- **Node.js** `>=22.17.0 <27` (check with `node --version`)
- **pnpm** (via Corepack: `corepack enable pnpm`, or `npm install -g pnpm`)
- **Git**

---

## 1. Clone & Bootstrap the Project

Fork the repository on GitHub, then replace `YOUR_GITHUB_USERNAME` with the account that owns your fork so `origin` points to a repository you can push to.

```bash
git clone https://github.com/YOUR_GITHUB_USERNAME/openfoodfacts-explorer.git
cd openfoodfacts-explorer
git checkout -b my-feature-branch
cp .env.example .env
pnpm install --frozen-lockfile
```

> [!TIP]
> `.env.example` is preconfigured to point to Open Food Facts' staging servers (`*.openfoodfacts.net`), so you can safely test without affecting production data.

---

## 2. Start the Dev Server & Explore a Page

Start Vite in development mode:

```bash
pnpm dev
```

Open <http://localhost:5173> in your browser:

1. Notice that navigating to <http://localhost:5173/search> redirects to a location-prefixed URL such as `/world-en/search`.
2. Open a product page — for example, `/world-en/products/3017620422003` — and inspect the scores, Knowledge Panels, and responsive layout.
3. Switch your system color preference between light and dark mode while viewing the page to see DaisyUI semantic tokens in action.

---

## 3. Run the Existing Tests

In a second terminal, run the unit test suite:

```bash
pnpm test
```

You can also run a single test file while iterating, for example:

```bash
pnpm vitest run src/lib/url-location.test.ts
```

---

## 4. Make a Small Change Safely

When adding or editing any feature, keep these three rules in mind:

1. **Internal Links**: Import `resolve` from `#lib/paths.js` (never from `$app/paths`) so `/{country}-{language}` prefixes are preserved.
2. **User-Facing Strings**: Add new keys to `src/lib/i18n/messages/en-US.json` first and use `$_('your.key', { default: 'Fallback' })`.
3. **Styling**: Use DaisyUI semantic classes (`bg-base-100`, `btn-primary`, `text-base-content`) instead of hardcoded hex colors.

For a small i18n exercise, edit `src/lib/i18n/messages/en-US.json` and change `landing.discover_project` from “Discover the Project” to “Learn About the Project”. In **Settings → General**, select **English (United States)**, then return to the home page. The button should display “Learn About the Project” and still open the same page.

---

## 5. Validate Before Opening a PR

Run the full validation suite:

```bash
pnpm format
pnpm lint
pnpm check
pnpm test
pnpm build
```

Once all five commands succeed, commit your changes using [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) (e.g., `fix: ...` or `feat: ...`) and follow [CONTRIBUTING.md](CONTRIBUTING.md) to open your Pull Request.

---

## Next Steps

- Understand how requests and routes work: [Explanation: Architecture Overview](architecture.md)
- Learn Svelte 5 & security conventions: [How-to: Engineering Best Practices](best-practices.md)
- Review UI patterns and tokens: [UX & Design Guide](DESIGN.md)
