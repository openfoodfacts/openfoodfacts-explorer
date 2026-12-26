import { describe, expect, it } from 'vitest';
import { variables } from './env';

describe('PUBLIC_SENTRY_DSN', () => {
	it('defaults to an empty string and preserves a configured DSN', () => {
		const validate = variables.PUBLIC_SENTRY_DSN.schema['~standard'].validate;
		expect(validate(undefined)).toEqual({ value: '' });
		expect(validate('')).toEqual({ value: '' });
		expect(validate('https://example.com/1')).toEqual({ value: 'https://example.com/1' });
	});
});

describe('CONTENTS_REPO', () => {
	const validate = variables.CONTENTS_REPO.schema['~standard'].validate;

	it('defaults to openfoodfacts-contents and accepts a fork', async () => {
		const value = 'openfoodfacts/openfoodfacts-contents';
		expect(await validate(undefined)).toEqual({ value });
		expect(await validate('')).toEqual({ value });
		expect(await validate('some-one/a.fork_1')).toEqual({ value: 'some-one/a.fork_1' });
	});

	it.each(['openfoodfacts-contents', 'a/b/c', 'https://github.com/a/b'])(
		'rejects %s',
		async (value) => {
			expect((await validate(value)).issues).toBeDefined();
		}
	);
});

describe.each(['CLIENT_IP_ALLOWED_ORIGINS', 'CONTENTS_PREVIEW_ORIGINS'] as const)('%s', (name) => {
	const validate = variables[name].schema['~standard'].validate;

	it('parses whitespace-separated origins and defaults', async () => {
		expect(await validate(' https://example.org\t https://example.net ')).toEqual({
			value: new Set(['https://example.org', 'https://example.net'])
		});
		expect(await validate('')).toEqual({ value: new Set() });
		expect(await validate(undefined)).toEqual({ value: new Set() });
	});

	it.each([
		'http://example.org',
		'https://example.org/path',
		'https://user@example.org',
		'https://example.org?q=1',
		'not-a-url'
	])('rejects invalid origin %s', async (value) => {
		expect((await validate(value)).issues).toBeDefined();
	});
});
