<script lang="ts">
	import { IMAGE_REPORT_URL } from '#lib/const.js';
	import { _ } from '#lib/i18n/index.js';
	import { trackOffEvent } from '#lib/analytics.js';
	import ImageModal from './ImageModal.svelte';
	import IconMdiFlagOutline from '@iconify-svelte/mdi/flag-outline';

	type Props = {
		src?: string;
		alt?: string;
		caption?: string;
		rawImageId?: number;
		productCode?: string;
		loading?: 'lazy' | 'eager';
	};
	let { src, alt, caption, rawImageId, productCode, loading = 'lazy' }: Props = $props();

	let modal: ImageModal;

	function getFullSizeImageUrl(url: string): string {
		return url.replace(/\.400\.|\.200\.|\.100\./, '.full.');
	}

	// Extract image ID from URL if not provided
	let imageId = $derived.by(() => {
		if (rawImageId != null) return rawImageId;
		if (src == null) return undefined;
		const match = src.match(/\/(\d+)\.(full|400|200|100)\.jpg/);
		return match ? parseInt(match[1]) : undefined;
	});

	let onclick = $derived.by(() => {
		if (src == null) {
			return undefined;
		}
		return () =>
			modal.displayImage(getFullSizeImageUrl(src), alt, imageId, productCode, src, caption);
	});
</script>

<ImageModal bind:this={modal} />

<div class="group relative flex items-center justify-center">
	<button class="flex cursor-pointer items-center justify-center" {onclick}>
		{#if src != null}
			<div class="flex items-center justify-center">
				<img
					{src}
					{alt}
					{loading}
					class="max-h-full max-w-full cursor-pointer rounded-lg object-contain"
				/>
			</div>
		{:else}
			<div
				class="mt-4 flex min-h-[120px] min-w-[120px] items-center justify-center rounded-lg bg-gray-200"
			>
				<img
					src="/Placeholder.svg"
					alt="Image not available"
					height="24"
					loading="lazy"
					aria-hidden="true"
				/>
			</div>
		{/if}
	</button>

	{#if imageId && productCode}
		<div class="absolute top-2 right-2 z-10 opacity-0 transition-opacity group-hover:opacity-100">
			<a
				class="btn btn-circle bg-base-100/80 btn-sm hover:bg-base-100"
				href={IMAGE_REPORT_URL(productCode, imageId)}
				target="_blank"
				rel="noopener noreferrer"
				aria-label={$_('product.report_to_nutripatrol', { default: 'Report to NutriPatrol' })}
				title={$_('product.report_to_nutripatrol', { default: 'Report to NutriPatrol' })}
				onclick={(e) => {
					e.stopPropagation();
					trackOffEvent('feature', 'report_problem_opened', 'image_report');
				}}
			>
				<IconMdiFlagOutline class="h-4 w-4" />
			</a>
		</div>
	{/if}
</div>
