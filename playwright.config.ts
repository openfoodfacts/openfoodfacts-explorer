import { defineConfig, devices } from '@playwright/test';

const APP_PORT = 4173;
const MOCK_PORT = 4010;
const MOCK_URL = `http://localhost:${MOCK_PORT}`;

// Point every external API at the local mock so tests are deterministic and offline.
const mockEnv = {
	PUBLIC_OFF_BASE_URL: MOCK_URL,
	PUBLIC_QUERY_BASE_URL: MOCK_URL,
	PUBLIC_SEARCH_BASE_URL: MOCK_URL,
	PUBLIC_FOLKSONOMY_API_URL: MOCK_URL,
	PUBLIC_PRICES_API_URL: MOCK_URL,
	PUBLIC_ROBOTOFF_URL: MOCK_URL,
	PUBLIC_IMAGES_URL: MOCK_URL,
	PUBLIC_NUTRIPATROL_URL: MOCK_URL,
	PUBLIC_AUTH_BASE_URL: MOCK_URL,
	PUBLIC_AUTH_PKCE_ID: 'e2e',
	PUBLIC_KEYCLOAK_REALM: 'e2e',
	PUBLIC_SENTRY_DSN: ''
};

export default defineConfig({
	testDir: 'e2e',
	// *.e2e.ts (not *.spec.ts) so Vitest's default glob never picks these up
	testMatch: '**/*.e2e.ts',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	workers: process.env.CI ? 1 : undefined,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: `http://localhost:${APP_PORT}`,
		trace: 'on-first-retry'
	},
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'] } },
		{ name: 'mobile', use: { ...devices['Pixel 7'] } },
		{ name: 'mobile-safari', use: { ...devices['iPhone 15'] } }
	],
	webServer: [
		{
			command: 'node e2e/mock-server.mjs',
			url: MOCK_URL,
			env: { MOCK_PORT: String(MOCK_PORT) },
			reuseExistingServer: !process.env.CI
		},
		{
			// Build and serve the production bundle with adapter-node, so the service worker, the CSP
			// and runtime env vars behave like a real deployment (`vite preview` ignores process env).
			// Set E2E_SKIP_BUILD=1 to reuse an existing build/ for faster local iteration.
			command: process.env.E2E_SKIP_BUILD ? 'node build' : 'pnpm build && node build',
			url: `http://localhost:${APP_PORT}`,
			env: { ...mockEnv, PORT: String(APP_PORT), HOST: '127.0.0.1' },
			timeout: 180_000,
			reuseExistingServer: !process.env.CI
		}
	]
});
