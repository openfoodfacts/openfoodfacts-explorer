import { beforeAll, describe, expect, it, vi } from 'vitest';
import { locale, waitLocale } from 'svelte-i18n';
import { render } from 'svelte/server';
import type { ProductDataSection } from '#lib/api.js';
import DataSources from './DataSources.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('https://example.org/products/1') } }));

const ALSO_CHECKED_BY = 'Product page also checked by';

/** Render the card and return its visible text, split at the list of other checkers. */
function renderCheckers(checks: Partial<ProductDataSection>) {
	const product: ProductDataSection = {
		created_t: 1,
		creator: 'creator',
		last_modified_t: 1,
		last_editor: 'editor',
		...checks
	};
	const { body } = render(DataSources, {
		props: { product, panels: {}, canEdit: false, barcode: '1' }
	});
	const text = body
		.replace(/<!--.*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ');
	const [stats, others] = text.split(ALSO_CHECKED_BY);
	const lastCheck = stats.slice(stats.indexOf('Last check'), stats.indexOf('Product added'));
	return { lastCheck, others };
}

describe('DataSources last check', () => {
	beforeAll(async () => {
		locale.set('en-US');
		await waitLocale();
	});

	it('names the last checker, not the first one, and lists the others', () => {
		const { lastCheck, others } = renderCheckers({
			checkers_tags: ['first', 'latest', 'second'],
			last_checker: 'latest',
			last_checked_t: 1624280397
		});

		expect(lastCheck).toContain('User: latest');
		expect(others).toContain('first , second');
		expect(others).not.toContain('latest');
	});

	it('does not list other checkers when there is only one', () => {
		const { lastCheck, others } = renderCheckers({
			checkers_tags: ['only'],
			last_checker: 'only',
			last_checked_t: 1624280397
		});

		expect(lastCheck).toContain('User: only');
		expect(others).toBeUndefined();
	});

	// The server drops last_checker and last_checked_t when a check is withdrawn, but keeps checkers_tags
	it('shows no checker when the product has no current check', () => {
		const { lastCheck, others } = renderCheckers({ checkers_tags: ['former', 'other'] });

		expect(lastCheck).toContain('Never checked');
		expect(lastCheck).toContain('Be the first to check this product');
		expect(lastCheck).not.toContain('former');
		expect(others).toBeUndefined();
	});
});
