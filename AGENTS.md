# Agent Guide — Open Food Facts Explorer

This is the canonical guide for AI agents working on this repository. **Read it before doing anything else.**
Humans should read [CONTRIBUTING.md](docs/CONTRIBUTING.md) instead.

Open Food Facts Explorer is a responsive, mobile-first **SvelteKit** frontend for browsing, searching and editing Open Food Facts product data.

**Stack:** SvelteKit · Svelte 5 (runes) · TypeScript · Vite · TailwindCSS v4 · DaisyUI v5 · pnpm · svelte-i18n · Iconify · Vitest · Playwright

---

## Setup

Run once in every fresh environment:

```bash
# Create the local environment file (the app does not start without it)
cp .env.example .env

# Install dependencies exactly as locked
pnpm install --frozen-lockfile
```

Calls to the real Open Food Facts APIs fail in sandboxed environments. This is expected: focus on UI and code correctness. The e2e tests use a local mock API and work offline.

## Commands

| Command         | Purpose                                                    | Approx. time       |
| --------------- | ---------------------------------------------------------- | ------------------ |
| `pnpm dev`      | Dev server at <http://localhost:5173>                      | ~3s (runs forever) |
| `pnpm format`   | Auto-format all files (Prettier)                           | ~5s                |
| `pnpm lint`     | `prettier --check` + ESLint                                | ~15s               |
| `pnpm check`    | TypeScript + Svelte type check                             | ~10s               |
| `pnpm test`     | Vitest unit tests (`*.test.ts` next to the source)         | ~5s                |
| `pnpm build`    | Production build                                           | ~20s               |
| `pnpm test:e2e` | Playwright tests in `e2e/` (`*.e2e.ts`) against a mock API | ~1min              |

`pnpm test:e2e` builds the app itself. Before the first run, install the browser with `pnpm exec playwright install chromium`. Set `E2E_SKIP_BUILD=1` to reuse an existing `build/`.

## Source structure

```text
src/
├── routes/           # SvelteKit pages and API endpoints
├── lib/
│   ├── api/          # External API integration (OFF, Folksonomy, Prices, Search)
│   ├── ui/           # Reusable Svelte components and forms
│   ├── i18n/         # svelte-i18n setup; messages/ holds the locale files
│   ├── knowledgepanels/  # Knowledge panel components
│   └── stores/       # Svelte stores
├── params.ts         # SvelteKit parameter matchers (e.g. barcode)
└── app.html          # HTML shell
e2e/                  # Playwright tests, mock server and fixtures
```

| Path                             | Purpose               |
| -------------------------------- | --------------------- |
| `src/routes/products/[barcode]/` | Product detail pages  |
| `src/routes/search/`             | Search                |
| `src/routes/settings/`           | User preferences      |
| `src/lib/ui/edit-product-steps/` | Product editing forms |

---

## Code rules

### UI and design

- **Read [docs/DESIGN.md](docs/DESIGN.md) before writing any UI code.** It defines component patterns, colour tokens, the button priority hierarchy and responsive conventions; follow them.
- Use DaisyUI semantic tokens (`bg-primary`, `text-base-content`). Never hardcode hex values.

### Internationalisation

- **Every user-facing string goes through svelte-i18n**, always with a `default` fallback: `$_('some.key', { default: 'Fallback text' })`. Import `_` from `#lib/i18n/index.js`.
- Add new keys to `src/lib/i18n/messages/en-US.json` first. It is the Crowdin source file; the other locale files are synced from Crowdin.

### Internal links

- Use `resolve` from `#lib/paths.js`, not SvelteKit's `$app/paths`: it keeps the active language and region prefix.
- Outside a page component, to resolve a path from a request URL, use `resolveForUrl` from `#lib/paths.js`.
- Exception: OAuth callback URLs are fixed, allowlisted endpoints. Build them with `resolve` from `$app/paths`, without a location prefix.

### Svelte 5: `binding_property_non_reactive`

In runes mode, `bind:` on a child component cannot target a sub-property of a `$bindable()` prop. For example, `bind:packagings={product.packagings}` warns because `product` is a `$bindable()` proxy whose sub-properties are not reactive binding targets. Pick the simplest fix:

1. **Pass the whole object** (preferred when the child needs several sub-properties): make the child accept `product` as a `$bindable()` prop, read sub-properties inside it, and update with `product = { ...product, subprop: newValue }`.
2. **One-way value + `oninput`** for native elements: replace ``bind:value={product[`key_${dynamic}`]}`` with

   ```svelte
   <textarea
   	value={product[`key_${dynamic}`] ?? ''}
   	oninput={(e) => {
   		product = { ...product, [`key_${dynamic}`]: e.currentTarget.value };
   	}}></textarea>
   ```

This applies only to `$bindable()` props. Properties of a component-local `$state({...})` object can be `bind:` targets directly.

---

## Workflow

### Community comments

- **Do not draft or rewrite community comments using an LLM.** This includes comments on issues, pull requests, and other community discussions.
- Leave comments to the human contributor, including comments claiming issues.

### 1. Before writing code: issues

- **A feature needs an issue before you start.** If none exists, create one. Bug fixes, docs changes and refactors may go straight to a PR.
- If the issue is underspecified or you have implementation questions, stop and ask the human contributor to clarify before writing any code.
- **Disclose that you are an AI agent** in every issue you create.
- **Fill in the issue template completely.** For a feature, preferably sketch how it could look before and after.
- The issue templates have no LLM disclosure field: add one yourself (for example under "Additional context") with your agent name, model version, how you were used (agentic / autocomplete / review) and the prompt, with credentials, tokens and private information replaced by a redacted summary.

### 2. Branches and commits

- Branch off `main`.
- Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`, …).
- The Husky pre-commit hook formats staged files. Do not skip it.

### 3. Before opening a PR (mandatory)

**Low effort PRs may be closed without a detailed review.** Before opening one, ask the human contributor to reproduce the problem and try your change by hand. If they have not, do not open the PR: tell them what to try. A request such as "find something to fix" is not enough on its own. For docs, CI or refactors, explaining the problem and checking the result is enough.

Run everything CI runs, and fix every error. **Never open a PR with failing format, lint, type check, tests or build.**

```bash
# Format, then run the same checks as CI
pnpm format
pnpm lint
pnpm check
pnpm test
pnpm build
pnpm test:e2e
```

Then validate manually: run `pnpm dev` and check that navigation, the search UI, the settings page and whatever you changed work without console errors.

### 4. Opening the PR

- **Title:** semantic, as in `fix(product-page): Repair this broken button`. CI checks it; allowed types are `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `build`, `ci`, `chore`, `revert`, `l10n`, `taxonomy`.
- **Body: always use the PR template, filled in completely.** `gh pr create --body` and the API skip the template, so never write the body from scratch: copy [`.github/pull_request_template.md`](.github/pull_request_template.md) to a temporary file outside the repository, fill it in, and pass it with `--body-file`:

  ```bash
  # Copy the template outside the repository, then fill in every section
  cp .github/pull_request_template.md "${TMPDIR:-/tmp}/pr-body.md"

  # Open the PR with the filled-in template as its body
  gh pr create --title "fix(scope): Short summary" --body-file "${TMPDIR:-/tmp}/pr-body.md"
  ```

- Keep all the headings. Write `N/A` in a section that does not apply, and tick only the checkboxes that are true.
- **Write for a tired reviewer:** plain words and complete sentences. Start from the problem as the person affected sees it (a user, a contributor or a maintainer), not from the code. Avoid jargon; if a technical term is needed, say what it means here. Leave out what the diff already shows. A short description that needs decoding is worse than a slightly longer clear one.
- **Never invent testing:** "How I tested it" contains only what was actually run or tried.
- **Related issue:** if the PR addresses an issue, link it with a closing keyword (`Fixes: #N` or `Closes: #N`). Every feature PR must link its issue.
- **LLM disclosure:** tick "I used an LLM / AI agent" and state your agent name, model version, how you were used (agentic / autocomplete / review) and what the human asked you to do. Quote their requests in their own words; do not summarize, translate or polish them. Redact credentials, tokens and private information as for issues.
- **Screenshot or video:** add before/after screenshots if the change is visual.
- Outside contributors may have at most 3 open PRs; a workflow closes any extra one automatically.

---

## Troubleshooting

| Problem                                 | Cause                               | Fix                                                                         |
| --------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------- |
| `Internal Error` or fetch failures      | External APIs blocked in sandbox    | Expected; ignore for UI work                                                |
| App won't start                         | Missing `.env`                      | `cp .env.example .env`                                                      |
| CI fails on lint/format                 | Unformatted code                    | `pnpm format`, then `pnpm lint`                                             |
| Build fails after a dependency change   | Stale `node_modules`                | `rm -rf node_modules`, then `pnpm install`; commit `pnpm-lock.yaml` changes |
| `binding_property_non_reactive` warning | `bind:` on a `$bindable()` sub-prop | See [Svelte 5](#svelte-5-binding_property_non_reactive) above               |
