import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAttributeGroups = vi.fn();
vi.mock('#lib/api/product.js', () => ({
	createProductsApi: () => ({ getAttributeGroups })
}));

const groups = [
	{
		id: 'nutritional_quality',
		attributes: [{ id: 'nutriscore', default: 'very_important' }, { id: 'low_salt' }]
	}
];

describe('loadDefaultPreferences', () => {
	beforeEach(() => {
		vi.resetModules();
		getAttributeGroups.mockReset();
	});

	it('turns the attribute groups into default preferences and caches them', async () => {
		getAttributeGroups.mockResolvedValue({ data: groups });
		const { loadDefaultPreferences } = await import('./defaultPreferences');

		const prefs = await loadDefaultPreferences(fetch);
		expect(prefs).toEqual([
			{
				type: 'attribute',
				groupId: 'nutritional_quality',
				attributeId: 'nutriscore',
				value: 'very_important'
			},
			{
				type: 'attribute',
				groupId: 'nutritional_quality',
				attributeId: 'low_salt',
				value: 'not_important'
			}
		]);
		await loadDefaultPreferences(fetch);
		expect(getAttributeGroups).toHaveBeenCalledTimes(1);
	});

	it('tries again after a failed request', async () => {
		getAttributeGroups
			.mockResolvedValueOnce({ error: 'down' })
			.mockResolvedValueOnce({ data: groups });
		const { loadDefaultPreferences } = await import('./defaultPreferences');

		await expect(loadDefaultPreferences(fetch)).rejects.toThrow();
		await expect(loadDefaultPreferences(fetch)).resolves.toHaveLength(2);
		expect(getAttributeGroups).toHaveBeenCalledTimes(2);
	});
});
