<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import { createProductsApi, type Product } from '#lib/api.js';
	import { getLanguageName } from '#lib/languages.js';

	import InfoTooltip from '../InfoTooltip.svelte';
	import ImageButton from '../ImageButton.svelte';

	import IconMdiFormatListBulleted from '@iconify-svelte/mdi/format-list-bulleted';
	import IconMdiHelpCircleOutline from '@iconify-svelte/mdi/help-circle-outline';
	import IconMdiClose from '@iconify-svelte/mdi/close';
	import IconMdiInformation from '@iconify-svelte/mdi/information';
	import IconMdiTextRecognition from '@iconify-svelte/mdi/text-recognition';
	import IconMdiLanguage from '@iconify-svelte/mdi/language';
	import IconMdiAutoFix from '@iconify-svelte/mdi/auto-fix';
	import IconMdiSpellcheck from '@iconify-svelte/mdi/spellcheck';
	import IconMdiCodeTags from '@iconify-svelte/mdi/code-tags';

	import { preferences } from '#lib/settings.js';
	import { getShortcutCtx } from '#lib/stores/shortcuts.js';
	import { onMount } from 'svelte';
	import { focusEditField } from '#lib/utils/fieldFocus.js';
	import { trackOffEvent } from '#lib/analytics.js';
	import TagsString from '#lib/ui/inputs/TagsString.svelte';

	type OCRResult = {
		status?: number;
		ingredients_text_from_image?: string | null;
		ingredients_text_from_image_orig?: string | null;
		text?: string;
		ingredients_text?: string;
		ocr_engine?: string;
	};

	type Props = {
		product: Product;
		getIngredientsImage: (language: string) => string | null;
		allergenNames?: string[];
		editMode?: boolean;
	};

	let {
		product = $bindable(),
		getIngredientsImage,
		allergenNames = [],
		editMode = false
	}: Props = $props();

	let showInfo = $state(false);
	let ocrLoading = $state(false);
	let activeDetectionCode = $state<string | null>(null);
	let activeSpellcheckCode = $state<string | null>(null);
	let preModalIngredientsText: Record<string, string | undefined> = {};
	let preModalLocalIngredientsText: Record<string, string | undefined> = {};

	async function snapshotIngredientsBeforeModal(code: string) {
		preModalLocalIngredientsText[code] = product[`ingredients_text_${code}`];
		preModalIngredientsText[code] = undefined;
		try {
			const api = createProductsApi(fetch);
			const { data: response } = await api.getProductV3(product.code);
			if (response && 'product' in response && response.product) {
				const serverText = (response.product as Record<string, unknown>)[
					`ingredients_text_${code}`
				];
				if (typeof serverText === 'string') {
					preModalIngredientsText[code] = serverText;
				}
			}
		} catch (err) {
			console.error('Failed to snapshot ingredients text:', err);
		}
	}

	function openDetectionModal(code: string) {
		activeDetectionCode = code;
		void snapshotIngredientsBeforeModal(code);
	}

	function openSpellcheckModal(code: string) {
		activeSpellcheckCode = code;
		void snapshotIngredientsBeforeModal(code);
	}

	function toggleInfo() {
		showInfo = !showInfo;
	}

	async function performOCR(languageCode: string) {
		if (!getIngredientsImage(languageCode)) {
			throw new Error('No ingredients image available for OCR');
		}

		ocrLoading = true;
		trackOffEvent('contribution', 'ocr_started', 'ingredients');

		try {
			const openfoodfacts = createProductsApi(fetch);
			const imagefield = `ingredients_${languageCode}`;

			console.debug(`Performing OCR for ${product.code} with imagefield: ${imagefield}`);

			// TODO: The typing is incorrect hence, doing casting. Needs to be fixed.
			const { data: tmpData, error } = await openfoodfacts.performOCR(product.code, imagefield);
			if (error) {
				console.error('Error performing OCR:', error);
				trackOffEvent('contribution', 'ocr_failed', 'ingredients');
				return;
			}

			const data = tmpData as OCRResult;
			if (!data || typeof data !== 'object') {
				console.warn('OCR failed - invalid result:', data);
				trackOffEvent('contribution', 'ocr_failed', 'ingredients');
				return;
			}
			const ocrText = data.ingredients_text_from_image || data.text || data.ingredients_text || '';
			if (!ocrText || !ocrText.trim()) {
				console.warn('OCR returned empty text:', data);
				trackOffEvent('contribution', 'ocr_failed', 'ingredients');
				return;
			}

			// Set OCR result
			product[`ingredients_text_${languageCode}`] = ocrText;
			trackOffEvent('contribution', 'ocr_succeeded', 'ingredients');
		} catch (error) {
			console.error('Error performing OCR:', error);
			trackOffEvent('contribution', 'ocr_failed', 'ingredients');
		} finally {
			ocrLoading = false;
		}
	}

	async function refreshIngredientsText(code: string) {
		const baselineServer = preModalIngredientsText[code];
		const baselineLocal = preModalLocalIngredientsText[code];
		try {
			const api = createProductsApi(fetch);
			const { data: response } = await api.getProductV3(product.code);
			if (response && 'product' in response && response.product) {
				const newText = (response.product as Record<string, unknown>)[`ingredients_text_${code}`];
				if (typeof newText !== 'string' || !newText.trim()) return;
				// Do not overwrite the local draft with an unverified/stale pre-annotation snapshot
				// or clobber edits the user made while the modal was open.
				const currentLocal = product[`ingredients_text_${code}`];
				if (baselineServer !== undefined && newText === baselineServer) return;
				if (baselineLocal !== undefined && currentLocal !== baselineLocal) return;
				if (newText !== currentLocal) {
					product = { ...product, [`ingredients_text_${code}`]: newText };
					preModalIngredientsText[code] = newText;
					preModalLocalIngredientsText[code] = newText;
				}
			}
		} catch (err) {
			console.error('Failed to refresh ingredients text:', err);
		}
	}

	let activeLang = $state(product.lang);
	const shortcutCtx = getShortcutCtx();

	function toggleMonospace() {
		$preferences.editing.monospaceIngredients = !$preferences.editing.monospaceIngredients;
	}

	onMount(() => {
		shortcutCtx.set('Shift+I', {
			description: $_('product.shortcuts.edit_product_ingredients'),
			action: () => focusEditField(`#ingredients-list-${activeLang}`)
		});

		return () => {
			shortcutCtx.delete('Shift+I');
		};
	});
</script>

{#if !editMode}
	<h2
		class="mb-6 items-center justify-center gap-2 text-center text-base font-bold text-primary md:text-lg lg:text-xl xl:text-2xl"
	>
		<IconMdiFormatListBulleted class="mr-1 h-6 w-6 align-middle" />
		{$_('product.edit.sections.ingredients')}
		<button type="button" class="ml-2 align-middle" aria-label="Info" onclick={toggleInfo}>
			<IconMdiHelpCircleOutline
				class="ml-4 h-6 w-6 text-primary hover:cursor-pointer hover:text-primary/70"
			/>
		</button>
	</h2>
	{#if showInfo}
		<div
			class="relative mb-4 flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-primary-content shadow-sm"
		>
			<button
				type="button"
				class="absolute top-2 right-2 m-2 rounded p-1 hover:bg-primary/10"
				aria-label="Close"
				onclick={toggleInfo}
			>
				<IconMdiClose class="h-5 w-5 text-primary" />
			</button>
			<IconMdiInformation class="mt-0.5 h-6 w-6 shrink-0 text-primary" />
			<span class="p-6 text-sm text-base-content/80 sm:text-base">
				{$_('product.edit.info.ingredients')}
			</span>
		</div>
	{/if}
{/if}
<div class="tabs tabs-lift">
	<div class="tab tab-disabled cursor-default">
		<IconMdiLanguage class="mr-1 h-5 w-5 align-middle" />
	</div>
	{#each Object.keys(product.languages_codes ?? {}) as code (code)}
		<input
			type="radio"
			name="ingredients_tabs"
			class="tab text-xs sm:text-sm"
			aria-label={getLanguageName(code)}
			checked={code === activeLang}
			onchange={() => (activeLang = code)}
		/>
		<div class="form-control tab-content border-base-300 bg-base-100 p-6">
			<div class="mb-4">
				{#if getIngredientsImage(code) != null}
					<div class="flex flex-col gap-3">
						<ImageButton src={getIngredientsImage(code) ?? undefined} productCode={product.code} />

						<div class="flex flex-wrap gap-2 self-start">
							<!-- OCR Button -->
							<button
								type="button"
								class={['btn btn-outline btn-sm', { loading: ocrLoading }]}
								disabled={ocrLoading}
								onclick={() => performOCR(code)}
							>
								{#if ocrLoading}
									<span class="loading h-4 w-4 loading-spinner"></span>
									<span>
										{$_('product.edit.extracting_ingredients', {
											default: 'Extracting ingredients...'
										})}
									</span>
								{:else}
									<IconMdiTextRecognition class="h-4 w-4" />
									<span>
										{$_('product.edit.extract_ingredients_from_image', {
											default: 'Extract ingredients from image'
										})}
									</span>
								{/if}
							</button>

							<!-- Scan with AI Button (Robotoff Detection) -->
							<button
								type="button"
								class="btn btn-outline btn-primary btn-sm"
								onclick={() => openDetectionModal(code)}
							>
								<IconMdiAutoFix class="h-4 w-4" />
								<span>{$_('product.edit.scan_with_ai', { default: 'Scan with AI' })}</span>
							</button>
						</div>
					</div>
				{:else}
					<p class="mb-4 alert text-sm alert-warning sm:text-base">
						{$_('product.edit.no_ingredients_image')}
					</p>
				{/if}
			</div>

			<div class="mb-1 flex items-center justify-between">
				<label class="label text-sm sm:text-base" for={`ingredients-list-${code}`}>
					<span class="flex items-center gap-2">
						{$_('product.edit.ingredients_list')} ({getLanguageName(code)})
						<InfoTooltip text={$_('product.edit.tooltips.ingredients_list')} />
					</span>
				</label>

				<button
					type="button"
					class={[
						'btn btn-square btn-ghost btn-xs sm:btn-sm',
						{ 'btn-active': $preferences.editing.monospaceIngredients }
					]}
					aria-pressed={Boolean($preferences.editing.monospaceIngredients)}
					aria-label={$_('product.edit.monospace_font', { default: 'Monospace font' })}
					title={$_('product.edit.monospace_tooltip', {
						default: "Switch to monospace font to spot OCR errors (e.g. 'rn' vs 'm', 'I' vs 'l')"
					})}
					onclick={toggleMonospace}
				>
					<IconMdiCodeTags class="h-4 w-4" />
				</button>
			</div>

			<textarea
				id={`ingredients-list-${code}`}
				class={[
					'textarea-bordered textarea w-full text-sm sm:text-base',
					{ 'font-mono': $preferences.editing.monospaceIngredients, 'opacity-50': ocrLoading }
				]}
				value={product[`ingredients_text_${code}`] ?? ''}
				oninput={(e) => {
					product = {
						...product,
						[`ingredients_text_${code}`]: (e.currentTarget as HTMLTextAreaElement).value
					};
				}}
				disabled={ocrLoading}></textarea>

			<!-- Spellcheck Button -->
			<div class="mt-2 flex justify-end">
				<button
					type="button"
					class="btn gap-1.5 btn-ghost text-primary btn-xs"
					onclick={() => openSpellcheckModal(code)}
				>
					<IconMdiSpellcheck class="h-4 w-4" />
					<span>
						{$_('product.edit.spellcheck_ingredients', {
							default: 'Spellcheck ingredients'
						})}
					</span>
				</button>
			</div>
		</div>
	{/each}
	{#if Object.keys(product.languages_codes ?? {}).length === 0}
		<div class="alert text-sm alert-warning sm:text-base">
			{$_('product.edit.no_languages_found')}
		</div>
	{/if}
</div>

<div class="mt-6 space-y-6">
	<div class="flex w-full flex-col gap-1.5">
		<label class="label">
			<span class="flex items-center gap-2 text-sm font-medium sm:text-base">
				{$_('product.edit.allergens', { default: 'Allergens' })}
				<InfoTooltip
					text={$_('product.edit.tooltips.allergens', {
						default: 'Allergens present in the product'
					})}
				/>
			</span>
		</label>
		<TagsString
			tagsString={product.allergens ?? ''}
			autocomplete={allergenNames}
			onChange={(v) => {
				product = { ...product, allergens: v };
			}}
		/>
	</div>

	<div class="flex w-full flex-col gap-1.5">
		<label class="label">
			<span class="flex items-center gap-2 text-sm font-medium sm:text-base">
				{$_('product.edit.traces', { default: 'Traces' })}
				<InfoTooltip
					text={$_('product.edit.tooltips.traces', {
						default: 'Traces of allergens that may be present'
					})}
				/>
			</span>
		</label>
		<TagsString
			tagsString={product.traces ?? ''}
			autocomplete={allergenNames}
			onChange={(v) => {
				product = { ...product, traces: v };
			}}
		/>
	</div>
</div>

<!-- Robotoff Ingredient Detection Modal -->
{#if activeDetectionCode != null}
	<dialog class="modal modal-open">
		<div class="relative modal-box max-w-4xl">
			<button
				type="button"
				class="btn absolute top-2 right-2 z-10 btn-circle btn-ghost btn-sm"
				aria-label={$_('product.edit.close', { default: 'Close' })}
				onclick={() => (activeDetectionCode = null)}
			>
				✕
			</button>
			<h3 class="mb-4 text-lg font-bold">
				{$_('product.edit.scan_with_ai', { default: 'Scan with AI' })}
			</h3>
			<robotoff-ingredient-detection
				product-code={product.code}
				oningredient-detection-state={(e: CustomEvent) => {
					if (e.detail?.state === 'annotated' || e.detail?.state === 'FINISHED') {
						if (activeDetectionCode) refreshIngredientsText(activeDetectionCode);
					}
				}}
			></robotoff-ingredient-detection>
		</div>
		<form method="dialog" class="modal-backdrop">
			<button type="button" onclick={() => (activeDetectionCode = null)}>
				{$_('product.edit.close', { default: 'Close' })}
			</button>
		</form>
	</dialog>
{/if}

<!-- Robotoff Ingredient Spellcheck Modal -->
{#if activeSpellcheckCode != null}
	<dialog class="modal modal-open">
		<div class="relative modal-box max-w-4xl">
			<button
				type="button"
				class="btn absolute top-2 right-2 z-10 btn-circle btn-ghost btn-sm"
				aria-label={$_('product.edit.close', { default: 'Close' })}
				onclick={() => (activeSpellcheckCode = null)}
			>
				✕
			</button>
			<robotoff-ingredient-spellcheck
				product-code={product.code}
				title-level="h3"
				oningredient-spellcheck-state={(e: CustomEvent) => {
					if (e.detail?.state === 'annotated' || e.detail?.state === 'FINISHED') {
						if (activeSpellcheckCode) refreshIngredientsText(activeSpellcheckCode);
					}
				}}
			></robotoff-ingredient-spellcheck>
		</div>
		<form method="dialog" class="modal-backdrop">
			<button type="button" onclick={() => (activeSpellcheckCode = null)}>
				{$_('product.edit.close', { default: 'Close' })}
			</button>
		</form>
	</dialog>
{/if}
