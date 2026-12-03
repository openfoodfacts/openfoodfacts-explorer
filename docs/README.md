# Open Food Facts Explorer Documentation

Welcome to the documentation hub for **Open Food Facts Explorer**, the next-generation SvelteKit frontend for [Open Food Facts](https://world.openfoodfacts.org).

Whether you are fixing your first bug, building a new product page feature, integrating an Open Food Facts backend service, or self-hosting Explorer, this documentation explains how the application works and the best practices we follow.

---

## Quick Navigation by Role

| Audience                  | Start Here                                                                        | What You Will Learn                                                  |
| ------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **New Contributors**      | [CONTRIBUTING.md](CONTRIBUTING.md) · [ARCHITECTURE.md](ARCHITECTURE.md)           | How to set up locally, how Explorer is structured, and how to submit |
| **Frontend Developers**   | [BEST_PRACTICES.md](BEST_PRACTICES.md) · [DESIGN.md](DESIGN.md)                   | Svelte 5 runes patterns, DaisyUI v5 tokens, a11y, and TypeScript     |
| **Feature & API Authors** | [API_INTEGRATION.md](API_INTEGRATION.md) · [STATE_AND_AUTH.md](STATE_AND_AUTH.md) | SDK factories, Knowledge Panels, Folksonomy, Prices, and OAuth PKCE  |
| **i18n & SEO**            | [ROUTING_AND_I18N.md](ROUTING_AND_I18N.md)                                        | Location-prefixed URLs, `#lib/paths.js`, `svelte-i18n`, and Crowdin  |
| **QA & Reviewers**        | [TESTING_AND_QUALITY.md](TESTING_AND_QUALITY.md)                                  | Vitest unit tests, linting, type checking, and pre-PR validation     |
| **Operators & DevOps**    | [DEPLOYMENT.md](DEPLOYMENT.md)                                                    | Environment variables, Node/Vercel adapters, Docker, and Sentry      |
| **AI Coding Agents**      | [AGENTS.md](../AGENTS.md)                                                         | Mandatory rules, bootstrap commands, and quality gates               |

---

## Documentation Index

### Architecture & Core Mechanics

- **[Architecture Overview](ARCHITECTURE.md)** — Tech stack, directory layout, SSR/CSR request lifecycle, multi-flavor support (`food`, `beauty`, `petfood`, `product`), Knowledge Panels, product editing, and PWA service worker.
- **[Routing, Location Prefixes & i18n](ROUTING_AND_I18N.md)** — How `/{country}-{language}/...` URLs work, `reroute` and `locationRedirect`, safe path resolution with `#lib/paths.js`, SEO canonical strategies, and `svelte-i18n` + Crowdin workflows.
- **[API Integration & Data Layer](API_INTEGRATION.md)** — How Explorer talks to Product Opener, Search, Robotoff, Folksonomy, Open Prices, Query, and NutriPatrol using `@openfoodfacts/openfoodfacts-nodejs` and OpenAPI-generated types.
- **[State, Preferences & Authentication](STATE_AND_AUTH.md)** — Keycloak OAuth 2.0 + PKCE flow, token refresh deduplication, persisted Svelte stores, and versioned preference migrations.

### Engineering & Design Standards

- **[Engineering Best Practices](BEST_PRACTICES.md)** — Svelte 5 runes, avoiding `binding_property_non_reactive`, `#lib/*` imports, security & DOMPurify SSR hygiene, i18n rules, and performance patterns.
- **[UX & Design Guide](DESIGN.md)** — Tailwind CSS v4 + DaisyUI v5 semantic tokens, button hierarchy, cards, alerts, responsive breakpoints, and accessibility.
- **[Web Components](webcomponents.md)** — Integration with `@openfoodfacts/openfoodfacts-webcomponents` (`<off-webcomponents-configuration>`, `<robotoff-contribution-message>`, `<folksonomy-editor>`).

### Quality, Contribution & Operations

- **[Testing & Quality Gates](TESTING_AND_QUALITY.md)** — Running `vitest`, `svelte-check`, `eslint`, `prettier`, and the mandatory pre-PR checklist.
- **[Deployment & Observability](DEPLOYMENT.md)** — Environment configuration, Vercel vs. Node adapters, Docker multi-stage builds, `/health` checks, Sentry, OpenTelemetry/Server-Timing, and Matomo.
- **[Contributing Guide](CONTRIBUTING.md)** — Issue workflow, Conventional Commits, PR checklist, and AI disclosure policy.
