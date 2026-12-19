# Open Food Facts Explorer Documentation

Welcome to the documentation hub for **Open Food Facts Explorer**, the next-generation SvelteKit frontend for [Open Food Facts](https://world.openfoodfacts.org).

This documentation is organized according to the **[Diátaxis](https://diataxis.fr/)** framework into four complementary quadrants: **Tutorials**, **How-to Guides**, **Explanation**, and **Reference**.

---

## Tutorials (Learning-Oriented)

Step-by-step lessons to get you up and running with Explorer:

- **[Tutorial: Your First Contribution](tutorial-getting-started.md)** — Set up Explorer locally, inspect a product page, run Vitest, and validate your first change.

---

## How-to Guides (Task-Oriented)

Practical recipes and standards for common engineering, design, and contribution tasks:

- **[How-to: Engineering Best Practices](best-practices.md)** — Svelte 5 runes, avoiding `binding_property_non_reactive`, `#lib/*` imports, SSR isolation, security & DOMPurify hygiene, and i18n rules.
- **[How-to: Testing & Quality Gates](testing-and-quality.md)** — Running `vitest`, `svelte-check`, `eslint`, `prettier`, and completing the mandatory pre-PR checklist.
- **[UX & Design Guide](DESIGN.md)** — Tailwind CSS v4 + DaisyUI v5 semantic tokens, button hierarchy, cards, alerts, responsive breakpoints, and accessibility.
- **[Contributing Guide](CONTRIBUTING.md)** — Issue workflow, Conventional Commits, PR checklist, and AI disclosure policy.

---

## Explanation (Understanding-Oriented)

Deep dives into how Explorer works and why it is designed this way:

- **[Explanation: Architecture Overview](architecture.md)** — Tech stack, repository layout, SSR/CSR request lifecycle, route map, multi-flavor support (`food`, `beauty`, `petfood`, `product`), Knowledge Panels, product editing, and PWA service worker.
- **[Explanation: Routing, Location Prefixes, SEO & i18n](routing-and-i18n.md)** — How `/{country}-{language}/...` URLs work, `reroute` and `locationRedirect`, safe path resolution with `#lib/paths.js`, SEO canonical strategies, and `svelte-i18n` + Crowdin workflows.
- **[Explanation: State Management, Preferences & Authentication](state-and-auth.md)** — Keycloak OAuth 2.0 + PKCE flow, token refresh deduplication, persisted Svelte stores, and versioned preference migrations.

---

## Reference (Information-Oriented)

Technical specifications, API wrappers, environment variables, and component contracts:

- **[Reference: API Integration & Data Layer](api-integration.md)** — How Explorer talks to Product Opener, Search, Robotoff, Folksonomy, Open Prices, Query, and NutriPatrol using `@openfoodfacts/openfoodfacts-nodejs` and OpenAPI-generated types.
- **[Reference: Deployment, Configuration & Observability](deployment.md)** — Environment variables, Vercel vs. Node adapters, Docker multi-stage builds, `/health` checks, Sentry, `Server-Timing`, and Matomo.
- **[Web Components](webcomponents.md)** — Integration with `@openfoodfacts/openfoodfacts-webcomponents` (`<off-webcomponents-configuration>`, `<robotoff-contribution-message>`, `<folksonomy-editor>`).

---

## AI Coding Agents

- **[AGENTS.md](../AGENTS.md)** — Canonical machine-readable rules, bootstrap commands, and mandatory quality gates for AI agents.
