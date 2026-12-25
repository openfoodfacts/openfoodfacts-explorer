<script lang="ts">
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { page } from '$app/state';
	import IconMdiCrop from '@iconify-svelte/mdi/crop';
	import IconMdiImagePlus from '@iconify-svelte/mdi/image-plus';

	import type { Product, ProductImage } from '#lib/api.js';
	import { PRODUCT_IMAGE_URL } from '#lib/const.js';
	import { getImageFieldName } from '#lib/utils.js';
	import type { ImageEditData } from '#lib/utils/imageEdit.js';
	import { getToastCtx } from '#lib/stores/toasts.js';
	import { _ } from '#lib/i18n/index.js';
	import ImageButton from '../ImageButton.svelte';
	import PhotoEditDialog from './PhotoEditDialog.svelte';
	import PhotoSelectDialog from './PhotoSelectDialog.svelte';
	import { cropProductImage, selectProductImage, unselectProductImage } from './imageActions.js';

	type Props = {
		product: Product;
		imageType: 'ingredients' | 'nutrition';
		language: string;
		imageUrl: string | null | undefined;
		alt?: string;
		emptyMessage: string;
	};

	let {
		product = $bindable(),
		imageType,
		language,
		imageUrl,
		alt = '',
		emptyMessage
	}: Props = $props();

	const toast = getToastCtx();

	let selectModal: PhotoSelectDialog | undefined = $state();
	let editModal: PhotoEditDialog | undefined = $state();
	let editingImage: ProductImage | undefined = $state();
	let isSaving = $state(false);

	const imageField = $derived(getImageFieldName(imageType, language, []));

	const selectedImgId = $derived.by(() => {
		const entry = product.images?.[imageField];
		if (entry != null && typeof entry === 'object' && 'imgid' in entry && entry.imgid != null) {
			return Number(entry.imgid);
		}
		return null;
	});

	const barcodePath = $derived(product.code.replace(/^(...)(...)(...)(.*)$/, '$1/$2/$3/$4'));

	const selectableImages = $derived.by((): ProductImage[] => {
		const images = product.images ?? {};
		const result: ProductImage[] = [];
		const seen = new SvelteSet<number>();

		for (const [key, value] of Object.entries(images)) {
			if (!/^\d+$/.test(key) || value == null || typeof value !== 'object') continue;
			const imgid = Number(key);
			if (seen.has(imgid)) continue;
			seen.add(imgid);
			const sizes = 'sizes' in value && value.sizes ? value.sizes : undefined;
			const url =
				sizes && '400' in sizes && sizes['400']
					? PRODUCT_IMAGE_URL(`${barcodePath}/${key}.400.jpg`)
					: '';
			if (!url) continue;
			result.push({
				typeId: 'other',
				type: 'other',
				imgid,
				url,
				alt: `#${key}`,
				uploaded_t: 'uploaded_t' in value ? Number(value.uploaded_t ?? 0) : 0,
				uploader: 'uploader' in value ? String(value.uploader ?? '') : ''
			});
		}
		return result;
	});

	function syncRefreshedImages() {
		const refreshedImages = page.data?.state?.product?.images;
		if (refreshedImages != null) {
			product = { ...product, images: refreshedImages };
		}
	}

	async function openCropDialog() {
		if (!imageUrl || selectedImgId == null) return;
		editingImage = {
			typeId: imageType,
			type: imageType,
			imgid: selectedImgId,
			url: PRODUCT_IMAGE_URL(`${barcodePath}/${selectedImgId}.400.jpg`),
			alt,
			uploaded_t: 0,
			uploader: ''
		};
		await tick();
		editModal?.openModal();
	}

	async function handleSelectImage(image: ProductImage) {
		isSaving = true;
		try {
			const ok = await selectProductImage(product.code, imageType, language, image.imgid, toast, {
				success: $_('product.edit.images.toast.select_success', { default: 'Image selected' }),
				error: $_('product.edit.images.toast.select_failed', { default: 'Failed to select image' })
			});
			if (ok) syncRefreshedImages();
		} finally {
			isSaving = false;
		}
	}

	async function handleSaveCrop(data: ImageEditData) {
		if (!editingImage) return;
		isSaving = true;
		try {
			const ok = await cropProductImage(
				product.code,
				imageType,
				language,
				editingImage.imgid,
				data,
				toast,
				{
					success: $_('product.edit.images.toast.crop_success', { default: 'Image cropped' }),
					error: $_('product.edit.images.toast.crop_failed', { default: 'Failed to crop image' })
				}
			);
			if (ok) {
				editingImage = undefined;
				syncRefreshedImages();
			}
		} finally {
			isSaving = false;
		}
	}

	async function handleUnselect() {
		isSaving = true;
		try {
			const ok = await unselectProductImage(product.code, imageType, language, toast, {
				success: $_('product.edit.images.toast.unselect_success', {
					default: 'Image unselected'
				}),
				error: $_('product.edit.images.toast.unselect_failed', {
					default: 'Failed to unselect image'
				})
			});
			if (ok) {
				editingImage = undefined;
				syncRefreshedImages();
			}
		} finally {
			isSaving = false;
		}
	}
</script>

{#if imageUrl != null}
	<div class="flex flex-col gap-3">
		<ImageButton src={imageUrl} {alt} productCode={product.code} />
		<div class="flex flex-wrap gap-2">
			{#if selectedImgId != null}
				<button
					type="button"
					class="btn btn-outline btn-sm"
					disabled={isSaving}
					onclick={openCropDialog}
				>
					<IconMdiCrop class="h-4 w-4" aria-hidden="true" />
					<span>{$_('product.edit.images.crop_image', { default: 'Crop image' })}</span>
				</button>
			{/if}
			{#if selectableImages.length > 0}
				<button
					type="button"
					class="btn btn-outline btn-sm"
					disabled={isSaving}
					onclick={() => selectModal?.openModal()}
				>
					<IconMdiImagePlus class="h-4 w-4" aria-hidden="true" />
					<span>{$_('product.edit.images.select_image', { default: 'Select image' })}</span>
				</button>
			{/if}
		</div>
	</div>
{:else}
	<div class="flex flex-col gap-3">
		<p class="alert text-sm alert-warning sm:text-base">{emptyMessage}</p>
		{#if selectableImages.length > 0}
			<button
				type="button"
				class="btn self-start btn-primary btn-sm"
				disabled={isSaving}
				onclick={() => selectModal?.openModal()}
			>
				<IconMdiImagePlus class="h-4 w-4" aria-hidden="true" />
				<span>{$_('product.edit.images.select_image', { default: 'Select image' })}</span>
			</button>
		{/if}
	</div>
{/if}

{#if editingImage}
	<PhotoEditDialog
		bind:this={editModal}
		reportImageUrl=""
		image={editingImage}
		{isSaving}
		onClose={() => (editingImage = undefined)}
		onSave={handleSaveCrop}
		onImageUnselected={handleUnselect}
	/>
{/if}

<PhotoSelectDialog bind:this={selectModal} images={selectableImages} onSelect={handleSelectImage} />
