import { describe, expect, it, vi } from 'vitest';
import type { FolksonomyTag } from '@openfoodfacts/openfoodfacts-nodejs';
import { removeFolksonomyTag, updateFolksonomyTag } from './folksonomyActions.js';

const baseTag: FolksonomyTag = {
	product: '3017620422003',
	k: 'packaging',
	v: 'plastic',
	version: 2,
	owner: 'user',
	last_edit: '2026-01-01T00:00:00Z',
	comment: null
};

describe('removeFolksonomyTag', () => {
	it('returns removed: true when API succeeds (null error)', async () => {
		const removeTag = vi.fn().mockResolvedValue(null);
		const result = await removeFolksonomyTag(baseTag, { removeTag });
		expect(result).toEqual({ removed: true });
		expect(removeTag).toHaveBeenCalledWith({ ...baseTag, version: 2 });
	});

	it('returns removed: false with error when API returns an error', async () => {
		const apiError = { status: 500, detail: 'Internal error' };
		const removeTag = vi.fn().mockResolvedValue(apiError);
		const result = await removeFolksonomyTag(baseTag, { removeTag });
		expect(result).toEqual({ removed: false, error: apiError });
	});

	it('throws before calling API when tag version is null', async () => {
		const removeTag = vi.fn();
		const tagWithoutVersion: FolksonomyTag = { ...baseTag, version: null as unknown as number };
		await expect(removeFolksonomyTag(tagWithoutVersion, { removeTag })).rejects.toThrow(
			'Tag version is null'
		);
		expect(removeTag).not.toHaveBeenCalled();
	});

	it('propagates rejection when API removeTag rejects', async () => {
		const removeTag = vi.fn().mockRejectedValue(new Error('Auth token is required'));
		await expect(removeFolksonomyTag(baseTag, { removeTag })).rejects.toThrow(
			'Auth token is required'
		);
	});
});

describe('updateFolksonomyTag', () => {
	it('returns updated: true when API succeeds (undefined error)', async () => {
		const putTag = vi.fn().mockResolvedValue(undefined);
		const result = await updateFolksonomyTag(baseTag, { putTag });
		expect(result).toEqual({ updated: true });
		expect(putTag).toHaveBeenCalledWith(baseTag);
	});

	it('returns updated: false with error when API returns an error object', async () => {
		const apiError = { detail: [{ loc: ['body'], msg: 'Invalid version', type: 'value_error' }] };
		const putTag = vi.fn().mockResolvedValue(apiError);
		const result = await updateFolksonomyTag(baseTag, { putTag });
		expect(result).toEqual({ updated: false, error: apiError });
	});

	it('propagates rejection when API putTag rejects', async () => {
		const putTag = vi.fn().mockRejectedValue(new Error('Auth token is required'));
		await expect(updateFolksonomyTag(baseTag, { putTag })).rejects.toThrow(
			'Auth token is required'
		);
	});
});
