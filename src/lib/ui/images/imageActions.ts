import { refreshAll } from '$app/navigation';
import {
	createImageSelectionWithCrop,
	createSimpleImageSelection,
	getProductImageUrl,
	selectAndCropImagesV3,
	unselectImageV3,
	type Product,
	type ProductImage
} from '#lib/api/product.js';
import type { ImageEditData } from '#lib/utils/imageEdit.js';

/**
 * Builds the list of uploaded raw product images for selection dialogs.
 */
export function getUploadedImages(product: Product): ProductImage[] {
	const images = product.images ?? {};
	const result: ProductImage[] = [];

	for (const [key, value] of Object.entries(images)) {
		if (!/^\d+$/.test(key) || value == null || typeof value !== 'object') continue;
		const sizes = 'sizes' in value && value.sizes ? value.sizes : undefined;
		const url =
			sizes && '400' in sizes && sizes['400']
				? getProductImageUrl(product.code, key, images)
				: null;
		if (!url) continue;
		result.push({
			typeId: 'other',
			type: 'other',
			imgid: Number(key),
			url,
			alt: `#${key}`,
			uploaded_t: 'uploaded_t' in value ? Number(value.uploaded_t ?? 0) : 0,
			uploader: 'uploader' in value ? String(value.uploader ?? '') : ''
		});
	}
	return result;
}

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
