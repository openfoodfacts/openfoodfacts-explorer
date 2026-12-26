import { expect, test, type Locator, type Page } from '@playwright/test';
import { blockExternalHosts } from './helpers';

/** The bubble is a pseudo-element, so its state can only be read from the computed style. */
const isOpen = (tooltip: Locator) =>
	tooltip.evaluate((el) => {
		const { content, opacity } = getComputedStyle(el, '::before');
		return content !== 'none' && opacity === '1';
	});

const expectOpen = (tooltip: Locator) => expect.poll(() => isOpen(tooltip)).toBe(true);
const expectClosed = (tooltip: Locator) => expect.poll(() => isOpen(tooltip)).toBe(false);

/** Centers of the icon and of the bubble, which DaisyUI draws 0.5rem above the icon. */
async function getPoints(tooltip: Locator) {
	return tooltip.evaluate((el) => {
		const { left, top, width, height } = el.getBoundingClientRect();
		const x = left + width / 2;
		const bubbleHeight = parseFloat(getComputedStyle(el, '::before').height);
		return {
			icon: { x, y: top + height / 2 },
			bubble: { x, y: top - 8 - bubbleHeight / 2 }
		};
	});
}

// Phones get cards instead of the comparison table, without the tooltips
test.skip(({ isMobile }) => isMobile, 'the comparison table is desktop only');

async function openComparePage(page: Page) {
	await blockExternalHosts(page);
	await page.goto('/compare/shared?barcodes=3017620422003,2000000000008');
	const tooltip = page.locator('.tooltip[data-tip^="Nutri-Score"]');
	await tooltip.scrollIntoViewIfNeeded();
	// Escape is handled on the client, so wait for hydration
	await page.waitForLoadState('networkidle');
	// Located by its button from here on: data-tip goes away while the tooltip is dismissed
	return page.locator('.tooltip', { has: page.locator('[aria-describedby]') }).first();
}

test('the tooltip stays open while the pointer moves onto its text', async ({ page }) => {
	const tooltip = await openComparePage(page);
	const { icon, bubble } = await getPoints(tooltip);

	// A closed bubble must not react to the pointer
	await page.mouse.move(bubble.x, bubble.y);
	await page.waitForTimeout(400);
	expect(await isOpen(tooltip)).toBe(false);

	await page.mouse.move(icon.x, icon.y);
	await expectOpen(tooltip);

	for (let y = icon.y; y >= bubble.y; y--) {
		await page.mouse.move(bubble.x, y);
		expect(await tooltip.evaluate((el) => el.matches(':hover'))).toBe(true);
	}
	await page.waitForTimeout(400);
	expect(await isOpen(tooltip)).toBe(true);

	await page.mouse.move(0, 0);
	await expectClosed(tooltip);
});

test('Escape closes the tooltip until the pointer or the focus comes back', async ({ page }) => {
	const tooltip = await openComparePage(page);
	const button = tooltip.getByRole('button');
	const { icon, bubble } = await getPoints(tooltip);

	await page.mouse.move(icon.x, icon.y);
	await expectOpen(tooltip);
	await page.keyboard.press('Escape');
	await expectClosed(tooltip);
	await page.mouse.move(0, 0);
	await page.mouse.move(icon.x, icon.y);
	await expectOpen(tooltip);
	await page.mouse.move(0, 0);
	await expectClosed(tooltip);

	await button.focus();
	await page.keyboard.press('Tab');
	await page.keyboard.press('Shift+Tab');
	await expect(button).toBeFocused();
	await expectOpen(tooltip);

	// Dismissing with the pointer on the bubble ends the hover, which must not reopen it
	await page.mouse.move(icon.x, icon.y);
	await page.mouse.move(bubble.x, bubble.y, { steps: 40 });
	await page.keyboard.press('Escape');
	await expectClosed(tooltip);
	await page.mouse.move(0, 0);
	await page.waitForTimeout(400);
	expect(await isOpen(tooltip)).toBe(false);
	await expect(button).toBeFocused();

	await page.keyboard.press('Tab');
	await page.keyboard.press('Shift+Tab');
	await expectOpen(tooltip);
});
