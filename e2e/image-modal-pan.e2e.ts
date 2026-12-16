import { expect, test, type Locator } from '@playwright/test';
import { blockExternalHosts, loadFixture } from './helpers';

// Barcode served by e2e/mock-server.mjs from the recorded product-rich fixture
const RICH = '3017620422003';
const rich = loadFixture('product-rich').product;

// 1x1 PNG served for every image request, so the viewer finishes loading offline
const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
	'base64'
);

async function readTranslation(img: Locator) {
	const style = (await img.getAttribute('style')) ?? '';
	const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(style);
	if (!match) throw new Error(`No translate() in style: ${style}`);
	return { x: Number(match[1]), y: Number(match[2]) };
}

test.describe('image modal pan', () => {
	test.beforeEach(async ({ page }) => {
		await blockExternalHosts(page);
		// Registered last, so it runs first: images get the stub, the rest falls through
		await page.route('**/*', (route) =>
			route.request().resourceType() === 'image'
				? route.fulfill({ contentType: 'image/png', body: PNG })
				: route.fallback()
		);
	});

	test('a drag that leaves the image keeps panning and ends on release', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));

		await page.goto(`/products/${RICH}`);
		await page
			.getByRole('button')
			.filter({ has: page.getByRole('img', { name: rich.product_name }) })
			.first()
			.click();

		const dialog = page.locator('dialog[open]');
		await expect(dialog.locator('.loading-spinner')).toHaveCount(0);

		// The pannable image, and the ResizableImage container that receives mousedown
		const image = dialog.locator('img.pointer-events-none');
		const container = dialog.locator('div:has(> img.pointer-events-none)');
		const box = await container.boundingBox();
		if (!box) throw new Error('Image container is not visible');

		const centerX = Math.round(box.x + box.width / 2);
		const centerY = Math.round(box.y + box.height / 2);
		// Inside the dialog padding, just left of the container
		const outsideX = Math.round(box.x) - 10;

		await page.mouse.move(centerX, centerY);
		await page.mouse.down();
		await page.mouse.move(centerX + 40, centerY, { steps: 4 });
		expect(await readTranslation(image)).toEqual({ x: 40, y: 0 });

		// Still holding the button: moving past the container edge keeps panning
		await page.mouse.move(outsideX, centerY, { steps: 4 });
		await page.mouse.move(outsideX, centerY + 30, { steps: 4 });
		const beforeRelease = await readTranslation(image);
		expect.soft(beforeRelease.y, 'pan follows the pointer outside the image').toBe(30);

		// Release outside the container, then move back over the image with no button held
		await page.mouse.up();
		await page.mouse.move(centerX, centerY, { steps: 4 });
		await page.mouse.move(centerX + 60, centerY, { steps: 4 });
		expect(await readTranslation(image), 'drag ends on release outside the image').toEqual(
			beforeRelease
		);

		expect(errors).toEqual([]);
	});
});
