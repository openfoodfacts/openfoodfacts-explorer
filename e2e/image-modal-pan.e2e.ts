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
	// WebKit collapses a zero y when serializing, writing translate(40px) with one value
	const match = /translate\((-?[\d.]+)px(?:, (-?[\d.]+)px)?\)/.exec(style);
	if (!match) throw new Error(`No translate() in style: ${style}`);
	return { x: Number(match[1]), y: match[2] === undefined ? 0 : Number(match[2]) };
}

/** Opens the image viewer on the product image and returns the pannable image and its container. */
async function openViewer(page: Page) {
	await page.goto(`/products/${RICH}`);
	const imageButton = page
		.getByRole('button')
		.filter({ has: page.getByRole('img', { name: rich.product_name }) })
		.first();
	const dialog = page.locator('dialog[open]');
	// On slow runners (WebKit under parallel load) the click can land before SvelteKit
	// has hydrated the button and the dialog never opens, so retry until it does
	await expect(async () => {
		if (!(await dialog.isVisible())) await imageButton.click({ timeout: 2000 });
		await expect(dialog).toBeVisible({ timeout: 2000 });
	}).toPass({ timeout: 15000 });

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
		hasTouch,
		browserName
	}) => {
		// touchscreen() dispatches touch input over the DevTools protocol, which only
		// exists in Chromium; WebKit has no equivalent, so this cannot run there
		test.skip(!hasTouch || browserName !== 'chromium', 'Needs touch input via CDP (Chromium only)');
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

	test('a cancelled touch ends the drag', async ({ page, hasTouch, browserName }) => {
		// touchscreen() dispatches touch input over the DevTools protocol, which only
		// exists in Chromium; WebKit has no equivalent, so this cannot run there
		test.skip(!hasTouch || browserName !== 'chromium', 'Needs touch input via CDP (Chromium only)');
		const { container, center } = await openViewer(page);
		const touch = await touchscreen(page);

		await touch.start(center.x, center.y);
		await expect(container).toHaveClass(/cursor-grabbing/);

		await touch.cancel();
		await expect(container, 'drag ends on touchcancel').not.toHaveClass(/cursor-grabbing/);
	});

	// Covers Alt-Tab, switching browser windows, and fullscreen-handoff cases. The OS gets the
	// mouseup so the window never does; a window blur event lets the viewer end the drag anyway.
	test('losing window focus mid-drag ends the drag', async ({ page }) => {
		const { image, container, center } = await openViewer(page);

		await page.mouse.move(center.x, center.y);
		await page.mouse.down();
		await page.mouse.move(center.x + 40, center.y, { steps: 4 });
		expect(await readTranslation(image)).toEqual({ x: 40, y: 0 });

		// The window loses focus while the button is still held. Chromium does not fire blur on
		// context.setOffline or newContext.focus in a headless run, so dispatch it explicitly.
		await page.evaluate(() => window.dispatchEvent(new FocusEvent('blur')));
		await expect(container, 'drag ends on window blur').not.toHaveClass(/cursor-grabbing/);

		// Pointer-up fires only to clean up the browser's own button state; without the blur
		// handler the image would have followed every subsequent mouse move.
		await page.mouse.up();
		const afterBlur = await readTranslation(image);
		await page.mouse.move(center.x + 100, center.y + 100, { steps: 4 });
		expect(await readTranslation(image), 'image stays put after the blur').toEqual(afterBlur);
	});

	// Covers the hybrid-device case flagged in review: a physical mouse moves with no button
	// pressed while a touch drag is live. The window listener used to reach the pan math and
	// jump the image because prev still held the touch coordinates. mouseMoveListener now
	// returns early when dragPointer !== 'mouse'.
	test('a bare mouse move during a touch drag does not disrupt the pan', async ({
		page,
		hasTouch,
		browserName
	}) => {
		// touchscreen() dispatches touch input over the DevTools protocol, which only
		// exists in Chromium; WebKit has no equivalent, so this cannot run there
		test.skip(!hasTouch || browserName !== 'chromium', 'Needs touch input via CDP (Chromium only)');
		const { image, container, center } = await openViewer(page);
		const touch = await touchscreen(page);

		await touch.start(center.x, center.y);
		await touch.move(center.x + 40, center.y);
		await expect.poll(() => readTranslation(image)).toEqual({ x: 40, y: 0 });

		// Dispatch a synthetic unbuttoned mouse move far from the touch point. The listener
		// must ignore it because dragPointer is 'touch', not mix its coordinates into prev.
		await page.evaluate(() => {
			window.dispatchEvent(
				new MouseEvent('mousemove', {
					clientX: 9999,
					clientY: 9999,
					buttons: 0,
					bubbles: true
				})
			);
		});
		expect(await readTranslation(image), 'mouse move during a touch drag must not pan').toEqual({
			x: 40,
			y: 0
		});
		await expect(container, 'touch drag must stay active').toHaveClass(/cursor-grabbing/);

		// Next touch move continues from the real touch position, not from the stray mouse coords.
		await touch.move(center.x + 60, center.y);
		await expect
			.poll(() => readTranslation(image), {
				message: 'touch drag continues normally after a stray mouse move'
			})
			.toEqual({ x: 60, y: 0 });

		await touch.end();
	});

	// Covers releasing the button outside the browser viewport and the context-menu cases: the
	// window never sees the mouseup, but the next mousemove arrives with e.buttons === 0.
	test('a mouse move with buttons released ends the drag', async ({ page }) => {
		const { image, container, center } = await openViewer(page);

		await page.mouse.move(center.x, center.y);
		await page.mouse.down();
		await page.mouse.move(center.x + 30, center.y, { steps: 4 });
		expect(await readTranslation(image)).toEqual({ x: 30, y: 0 });

		// A mousemove with buttons: 0 is what the window receives on the first move after the
		// button was released outside the viewport. Dispatch it directly; Playwright's mouse.move
		// infers buttons from mouse.down state and cannot produce this shape on its own.
		const landed = { x: center.x + 50, y: center.y };
		await page.evaluate(({ x, y }) => {
			window.dispatchEvent(
				new MouseEvent('mousemove', { clientX: x, clientY: y, buttons: 0, bubbles: true })
			);
		}, landed);
		// The listener must end the drag and return before the pan math, so the image stays at
		// the last button-down position rather than jumping to the buttons=0 coordinates.
		expect(await readTranslation(image), 'buttons=0 move does not pan the image').toEqual({
			x: 30,
			y: 0
		});
		await expect(container, 'drag ends on a buttons=0 move').not.toHaveClass(/cursor-grabbing/);

		// Playwright still thinks the button is down; releasing clears its internal state without
		// moving the image, because isDragging is already false.
		await page.mouse.up();
		const afterRelease = await readTranslation(image);
		await page.mouse.move(center.x + 200, center.y + 200, { steps: 4 });
		expect(await readTranslation(image), 'image stays put after the stale release').toEqual(
			afterRelease
		);
	});
});
