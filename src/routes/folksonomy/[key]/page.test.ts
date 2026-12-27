import { beforeEach, describe, expect, it, vi } from 'vitest';
import { load } from './+page';

const { getProducts, searchGet } = vi.hoisted(() => ({ getProducts: vi.fn(), searchGet: vi.fn() }));

vi.mock('#lib/api/folksonomy.js', () => ({ createFolksonomyApi: () => ({ getProducts }) }));
vi.mock('#lib/api/search.js', () => ({ createSearchApi: () => ({ searchGet }) }));

const setTags = (total: number) => {
	const data = [];
	for (let i = 1; i <= total; i++) {
		data.push({ product: String(i), k: 'color', v: 'red' });
	}
	getProducts.mockResolvedValue({ data });
};

const loadPage = async (query = '') => {
	const url = new URL(`http://localhost/world-en/folksonomy/color${query}`);
	const event = { fetch, params: { key: 'color' }, url };
	const ans = await load(event as unknown as Parameters<typeof load>[0]);
	if (!ans) {
		throw new Error('Expected a result');
	}
	return ans;
};

describe('Folksonomy key page loader', () => {
	beforeEach(() => {
		searchGet.mockReset().mockResolvedValue({ data: { hits: [] } });
	});

	it('loads all the product names in one request', async () => {
		setTags(3);
		searchGet.mockResolvedValue({
			data: { hits: [{ code: '1', product_name: 'Red apple' }, { code: '2' }] }
		});

		const ans = await loadPage();

		expect(searchGet).toHaveBeenCalledOnce();
		expect(searchGet).toHaveBeenCalledWith({
			q: 'code:("1" OR "2" OR "3")',
			page_size: 3,
			fields: 'code,product_name'
		});
		expect(ans.names).toEqual({ '1': 'Red apple', '2': '' });
		expect(ans.totalPages).toBe(1);
	});

	it('only loads the products of the current page', async () => {
		setTags(120);

		const ans = await loadPage('?page=3');

		const codes = [];
		for (let i = 101; i <= 120; i++) {
			codes.push(`"${i}"`);
		}

		expect(ans.tags).toHaveLength(20);
		expect(ans.tags[0].product).toBe('101');
		expect(ans.totalPages).toBe(3);
		expect(searchGet.mock.calls[0][0].page_size).toBe(20);
		expect(searchGet.mock.calls[0][0].q).toBe(`code:(${codes.join(' OR ')})`);
	});

	it('shows the last page when the page number is too high', async () => {
		setTags(60);

		const ans = await loadPage('?page=9');

		expect(ans.page).toBe(2);
		expect(ans.tags).toHaveLength(10);
	});

	it('keeps the tags when the names fail to load', async () => {
		setTags(2);
		vi.spyOn(console, 'error').mockImplementationOnce(() => {});
		searchGet.mockResolvedValue({ error: 'Failed' });

		const ans = await loadPage();

		expect(ans.tags).toHaveLength(2);
		expect(ans.names).toEqual({});
	});

	it('does not search when the key has no products', async () => {
		setTags(0);

		const ans = await loadPage();

		expect(searchGet).not.toHaveBeenCalled();
		expect(ans.page).toBe(1);
	});

	it('rejects an invalid page number', async () => {
		setTags(2);
		await expect(loadPage('?page=0')).rejects.toMatchObject({ status: 400 });
		await expect(loadPage('?page=abc')).rejects.toMatchObject({ status: 400 });
	});
});
