import { expect, test, type Locator, type Page } from '@playwright/test';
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

/** Opens the image viewer on the product image and returns the pannable image and its container. */
async function openViewer(page: Page) {
	await page.goto(`/products/${RICH}`);
	await page
		.getByRole('button')
		.filter({ has: page.getByRole('img', { name: rich.product_name }) })
		.first()
		.click();

	const dialog = page.locator('dialog[open]');
	await expect(dialog.locator('.loading-spinner')).toHaveCount(0);

	const image = dialog.locator('img.pointer-events-none');
	const container = dialog.locator('div:has(> img.pointer-events-none)');
	const box = await container.boundingBox();
	if (!box) throw new Error('Image container is not visible');

	return {
		image,
		container,
		center: { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) },
		// Inside the dialog padding, just left of the container
		outsideX: Math.round(box.x) - 10
	};
}

/** Sends real touch input through the DevTools protocol (Chromium only). */
async function touchscreen(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	return {
		start: (x: number, y: number) =>
			cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }),
		move: (x: number, y: number) =>
			cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }),
		end: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
		cancel: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
	};
}

test.describe('image viewer pan', () => {
	let errors: string[] = [];

	test.beforeEach(async ({ page }) => {
		errors = [];
		page.on('pageerror', (err) => errors.push(err.message));
		await blockExternalHosts(page);
		// Registered last, so it runs first: images get the stub, the rest falls through
		await page.route('**/*', (route) =>
			route.request().resourceType() === 'image'
				? route.fulfill({ contentType: 'image/png', body: PNG })
				: route.fallback()
		);
	});

	test.afterEach(() => {
		expect(errors).toEqual([]);
	});

	test('a mouse drag that leaves the image keeps panning and ends on release', async ({ page }) => {
		const { image, container, center, outsideX } = await openViewer(page);

		await page.mouse.move(center.x, center.y);
		await page.mouse.down();
		await page.mouse.move(center.x + 40, center.y, { steps: 4 });
		expect(await readTranslation(image)).toEqual({ x: 40, y: 0 });

		// Still holding the button: moving past the container edge keeps panning
		await page.mouse.move(outsideX, center.y, { steps: 4 });
		await page.mouse.move(outsideX, center.y + 30, { steps: 4 });
		const beforeRelease = await readTranslation(image);
		expect.soft(beforeRelease.y, 'pan follows the pointer outside the image').toBe(30);

		// Release outside the container, then move back over the image with no button held
		await page.mouse.up();
		await expect(container, 'drag ends on release outside the image').not.toHaveClass(
			/cursor-grabbing/
		);
		await page.mouse.move(center.x, center.y, { steps: 4 });
		await page.mouse.move(center.x + 60, center.y, { steps: 4 });
		expect(await readTranslation(image), 'image stays put after the release').toEqual(
			beforeRelease
		);
	});

	test('a mouse drag that starts outside the image does not pan', async ({ page }) => {
		const { image, container, center, outsideX } = await openViewer(page);

		await page.mouse.move(outsideX, center.y);
		await page.mouse.down();
		await page.mouse.move(center.x, center.y, { steps: 4 });
		await page.mouse.move(center.x + 40, center.y, { steps: 4 });

		await expect(container).not.toHaveClass(/cursor-grabbing/);
		expect(await readTranslation(image)).toEqual({ x: 0, y: 0 });
		await page.mouse.up();
	});

	// Touch events keep targeting the element where the touch started, so this already worked
	// before the fix. It guards the touch path, which still listens on the container.
	test('a touch drag keeps panning outside the image and ends when lifted', async ({
		page,
		hasTouch
	}) => {
		test.skip(!hasTouch, 'Needs touch input');
		const { image, container, center, outsideX } = await openViewer(page);
		const touch = await touchscreen(page);

		// Chromium delivers touchmove on the next animation frame, so poll instead of reading once
		await touch.start(center.x, center.y);
		await touch.move(center.x + 40, center.y);
		await expect.poll(() => readTranslation(image)).toEqual({ x: 40, y: 0 });

		await touch.move(outsideX, center.y);
		await touch.move(outsideX, center.y + 30);
		await expect
			.poll(async () => (await readTranslation(image)).y, {
				message: 'pan follows the finger outside the image'
			})
			.toBe(30);

		await touch.end();
		await expect(container).not.toHaveClass(/cursor-grabbing/);
	});

	test('a cancelled touch ends the drag', async ({ page, hasTouch }) => {
		test.skip(!hasTouch, 'Needs touch input');
		const { container, center } = await openViewer(page);
		const touch = await touchscreen(page);

		await touch.start(center.x, center.y);
		await expect(container).toHaveClass(/cursor-grabbing/);

		await touch.cancel();
		await expect(container, 'drag ends on touchcancel').not.toHaveClass(/cursor-grabbing/);
	});
});
