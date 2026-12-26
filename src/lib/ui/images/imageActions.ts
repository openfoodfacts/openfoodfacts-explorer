import { refreshAll } from '$app/navigation';
import {
	createImageSelectionWithCrop,
	createSimpleImageSelection,
	selectAndCropImagesV3,
	unselectImageV3
} from '#lib/api.js';
import type { ImageEditData } from '#lib/utils/imageEdit.js';

type ToastNotifier = {
	success: (message: string) => void;
	error: (message: string) => void;
};

/**
 * Selects an existing product image for a specific field and language.
 */
export async function selectProductImage(
	barcode: string,
	imageType: string,
	language: string,
	imgid: number,
	toast: ToastNotifier,
	messages: { success: string; error: string }
): Promise<boolean> {
	try {
		const selectionData = createSimpleImageSelection(imageType, language, imgid);
		const result = await selectAndCropImagesV3(fetch, barcode, selectionData);
		if (result.error || result.data?.status !== 'success') {
			toast.error(messages.error);
			return false;
		}
		toast.success(messages.success);
		await refreshAll();
		return true;
	} catch (err) {
		console.error('Failed to select image:', err);
		toast.error(messages.error);
		return false;
	}
}

/**
 * Crops/rotates an existing product image for a specific field and language.
 */
export async function cropProductImage(
	barcode: string,
	imageType: string,
	language: string,
	imgid: number,
	data: ImageEditData,
	toast: ToastNotifier,
	messages: { success: string; error: string }
): Promise<boolean> {
	try {
		const hasCropData = data.cropData.width > 0 && data.cropData.height > 0;
		const params = {
			angle: data.rotationAngle,
			normalize: true,
			white_magic: false,
			...(hasCropData && {
				x1: Math.round(data.cropData.x),
				y1: Math.round(data.cropData.y),
				x2: Math.round(data.cropData.x + data.cropData.width),
				y2: Math.round(data.cropData.y + data.cropData.height)
			})
		};
		const selectionData = createImageSelectionWithCrop(imageType, language, imgid, params);
		const result = await selectAndCropImagesV3(fetch, barcode, selectionData);
		if (result.error || result.data?.status !== 'success') {
			toast.error(messages.error);
			return false;
		}
		toast.success(messages.success);
		await refreshAll();
		return true;
	} catch (err) {
		console.error('Failed to crop image:', err);
		toast.error(messages.error);
		return false;
	}
}

/**
 * Unselects the current image for a specific field and language.
 */
export async function unselectProductImage(
	barcode: string,
	imageType: string,
	language: string,
	toast: ToastNotifier,
	messages: { success: string; error: string }
): Promise<boolean> {
	try {
		const result = await unselectImageV3(fetch, barcode, imageType, language);
		if (result.error || result.data?.status !== 'success') {
			toast.error(messages.error);
			return false;
		}
		toast.success(messages.success);
		await refreshAll();
		return true;
	} catch (err) {
		console.error('Failed to unselect image:', err);
		toast.error(messages.error);
		return false;
	}
}
