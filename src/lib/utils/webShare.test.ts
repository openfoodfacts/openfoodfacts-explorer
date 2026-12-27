import { afterEach, expect, it, vi } from 'vitest';

import { shareContent } from './webShare';

vi.mock('$app/env', () => ({ browser: true }));

afterEach(() => vi.unstubAllGlobals());

it('copies the URL and reports clipboard success when native sharing is unavailable', async () => {
	const writeText = vi.fn().mockResolvedValue(undefined);
	const onClipboard = vi.fn();
	const url = 'https://world.openfoodfacts.org/product/3017620422003';

	vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
	vi.stubGlobal('navigator', { clipboard: { writeText } });

	await shareContent({ url }, { onClipboard });

	expect(writeText).toHaveBeenCalledExactlyOnceWith(url);
	expect(onClipboard).toHaveBeenCalledTimes(1);
});

it('uses the clipboard on desktop even when native sharing is available', async () => {
	const share = vi.fn().mockResolvedValue(undefined);
	const canShare = vi.fn().mockReturnValue(true);
	const writeText = vi.fn().mockResolvedValue(undefined);
	const onClipboard = vi.fn();
	const url = 'https://world.openfoodfacts.org/product/3017620422003';

	vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
	vi.stubGlobal('navigator', { share, canShare, clipboard: { writeText } });

	await shareContent({ url }, { onClipboard });

	expect(share).not.toHaveBeenCalled();
	expect(writeText).toHaveBeenCalledExactlyOnceWith(url);
	expect(onClipboard).toHaveBeenCalledTimes(1);
});
