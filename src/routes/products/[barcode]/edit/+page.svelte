<script lang="ts">
	import { goto } from '#lib/navigation.js';
	import ISO6391 from 'iso-639-1';
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { _, locale } from '#lib/i18n/index.js';
	import { trackOffEvent } from '#lib/analytics.js';

	import {
		getOrDefault,
		type SelectedImage,
		type Taxonomy,
		type Unit,
		type Product,
		type Nutriments,
		type RawImage,
		addOrEditProductV2,
		updateBarcode,
		updatePackagingsV3,
		deleteProduct,
		updateObsoleteStatusV3,
		toNutritionForm,
		toInputSetUpdates,
		applyUpdates,
		updateNutritionV3,
		NUTRITION_COLUMNS
	} from '#lib/api.js';
	import { getToastCtx } from '#lib/stores/toasts.js';
	import { getLanguageCode } from '#lib/settings.js';
	import EditProductForm from '#lib/ui/EditProductForm.svelte';
	import AddProductForm from '#lib/ui/AddProductForm.svelte';
	import SavingDialog from '#lib/ui/SavingDialog.svelte';
	import { getShortcutCtx } from '#lib/stores/shortcuts.js';
	import { userInfo } from '#lib/stores/user.js';

	import type { PageData } from './$types';
	import { PRODUCT_IMAGE_URL, PRODUCT_STATUS } from '#lib/const.js';
	import { getLanguageName } from '#lib/languages.js';
	import { page } from '$app/state';
	import { dev } from '$app/env';
	import IconMdiAlert from '@iconify-svelte/mdi/alert';
	import { resolve } from '#lib/paths.js';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	const toastCtx = getToastCtx();
	const shortcutCtx = getShortcutCtx();

	function createEmptyImage(): SelectedImage | RawImage {
		return {
			url: '',
			sizes: {
				full: { w: 0, h: 0 },
				100: { w: 0, h: 0 },
				400: { w: 0, h: 0 }
			},
			uploaded_t: 0,
			uploader: ''
		};
	}

	let emptyProduct: Product = $derived.by(() => {
		const code = page.params.barcode;
		if (!code || code.length < 1) {
			throw new Error('Barcode is required to create an empty product');
		}

		return {
			_id: '',
			code,
			created_t: 0,
			creator: '',
			last_modified_t: 0,
			last_editor: '',

			product_name: '',
			product_name_en: '',
			quantity: '',
			categories: '',
			labels: '',
			brands: '',
			stores: '',
			origins: '',
			countries: '',
			allergens: '',
			traces: '',
			link: '',
			ingredients_text: '',
			ingredients_text_en: '',
			serving_size: '',
			manufacturing_places: '',
			product_type: '',

			images: {
				front: createEmptyImage(),
				ingredients: createEmptyImage()
			},

			nutriscore_grade: '',
			nova_group: 0,
			ecoscore_grade: '',

			knowledge_panels: {},
			_keywords: [],
			additives_n: 0,
			ingredients: [],
			additives_tags: [],

			image_front_url: '',
			image_front_small_url: '',
			image_ingredients_url: '',
			image_ingredients_small_url: '',
			image_ingredients_thumb_url: '',
			image_nutrition_url: '',
			image_nutrition_small_url: '',
			image_nutrition_thumb_url: '',

			brands_tags: [],
			categories_tags: [],
			categories_hierarchy: [],
			stores_tags: [],
			labels_tags: [],
			origins_tags: [],
			countries_tags: [],
			allergens_tags: [],
			traces_tags: [],

			nutriments: {} as Nutriments,

			source: {
				fields: [],
				id: '',
				images: [],
				import_t: 0,
				manufacturer: '',
				name: '',
				source_licence: '',
				source_licence_url: '',
				url: ''
			},

			languages_codes: { en: 1 },
			lang: 'en',
			emb_codes: '',
			emb_codes_tags: [],
			editors_tags: [],
			last_checked_t: 0,
			checkers_tags: [],
			states_hierarchy: []
		};
	});

	function getNames(taxo: Taxonomy) {
		return Object.values(taxo)
			.map((t) => getOrDefault(t.name, getLanguageCode($locale ?? undefined)))
			.filter((t): t is string => t !== undefined);
	}

	function getUnits(taxo: Taxonomy<Unit>) {
		const units = new SvelteSet<string>();

		for (const taxoNode of Object.values(taxo)) {
			const localizedUnits = [
				...Object.values(taxoNode.name),
				...Object.values(taxoNode.symbol ?? {})
			];

			for (const unit of localizedUnits) {
				const normalizedUnit = unit.toLowerCase().trim();
				if (normalizedUnit !== '') {
					units.add(normalizedUnit);
				}
			}
		}

		return [...units];
	}

	let categoryNames = $derived(getNames(data.categories));
	let labelNames = $derived(getNames(data.labels));
	let brandNames = $derived(getNames(data.brands));
	let storeNames = $derived(getNames(data.stores));
	let originNames = $derived(getNames(data.origins));
	let countriesNames = $derived(getNames(data.countries));
	let allergenNames = $derived(getNames(data.allergens));
	let units = $derived(getUnits(data.units));

	function createProductStore(data: PageData): Product {
		return data.state.status === PRODUCT_STATUS.EMPTY ||
			!('product' in data.state) ||
			!data.state.product
			? emptyProduct
			: {
					...data.state.product,
					emb_codes: data.state.product.emb_codes ?? '',
					categories: data.state.product.categories ?? '',
					labels: data.state.product.labels ?? '',
					brands: data.state.product.brands ?? '',
					stores: data.state.product.stores ?? '',
					origins: data.state.product.origins ?? '',
					countries: data.state.product.countries ?? '',
					allergens: data.state.product.allergens ?? '',
					traces: data.state.product.traces ?? '',
					allergens_tags: (data.state.product.allergens_tags as string[]) ?? [],
					traces_tags: (data.state.product.traces_tags as string[]) ?? [],
					languages_codes: data.state.product.languages_codes ?? {},
					// @ts-expect-error - FIXME: to be fixed in the SDK
					images: data.state.product.images ?? {},
					// @ts-expect-error - FIXME: to be fixed in the SDK
					nutriments: data.state.product.nutriments ?? {}
				};
	}

	// svelte-ignore state_referenced_locally
	let product = $state<Product>(createProductStore(data));

	const loadedNutrition = () => toNutritionForm(data.inputSets);
	let nutrition = $state(loadedNutrition());
	// What the server holds: the edits are compared against this, also when saving again
	let savedNutrition = loadedNutrition();

	$effect(() => {
		const currentBarcode = page.params.barcode;
		untrack(() => {
			if (product.code !== currentBarcode) {
				product = createProductStore(data);
				nutrition = loadedNutrition();
				savedNutrition = loadedNutrition();
			}
		});
	});

	let comment = $state('');

	const languageCodes = ISO6391.getAllCodes();
	let languageSearch = $state('');

	let filteredLanguages = $derived(
		languageCodes.filter((code) => {
			if (product.languages_codes[code] !== undefined) {
				return false;
			}
			const language = getLanguageName(code);
			return language.toLowerCase().includes(languageSearch.toLowerCase());
		})
	);

	let isSubmitting = $state(false);
	// Saving the form, as opposed to the moderator actions that also set isSubmitting
	let isSaving = $state(false);
	let productNotFound = $derived(data.state.status === 'empty');

	async function handleBarcodeCorrection(newCode: string) {
		try {
			const { data, error } = await updateBarcode(fetch, product.code, newCode);
			if (error) {
				console.error(error);
				toastCtx.error(
					$_('product.moderator.barcode_correction_error', { default: 'Failed to update barcode' })
				);
			} else if (data) {
				toastCtx.success(
					$_('product.moderator.barcode_correction_success', {
						default: 'Barcode updated successfully'
					})
				);
				goto(`/products/${newCode}`);
			} else {
				toastCtx.error(
					$_('product.moderator.barcode_correction_error', { default: 'Failed to update barcode' })
				);
			}
		} catch (err) {
			console.error(err);
			toastCtx.error(
				$_('product.moderator.barcode_correction_error', { default: 'Failed to update barcode' })
			);
		}
	}

	async function handleDeleteProduct(comment: string) {
		if (isSubmitting) {
			return;
		}
		isSubmitting = true;
		const { data, error } = await deleteProduct(fetch, product.code, comment);
		isSubmitting = false;

		if (data && !error) {
			trackOffEvent('contribution', 'product_deleted');
			toastCtx.success(
				$_('product.moderator.delete_product_success', {
					default: 'Product deleted successfully.'
				})
			);
			goto('/');
		} else {
			if (error) {
				console.error(error);
			}
			toastCtx.error(
				$_('product.moderator.delete_product_error', {
					default: 'Failed to delete product. Please try again.'
				})
			);
		}
	}

	async function submit() {
		isSubmitting = true;
		isSaving = true;
		const commentValue = comment;
		// Navigating to another product replaces the form state while the requests are running
		const saving = product;
		const form = nutrition;
		const originalObsolete = 'product' in data.state ? data.state.product?.obsolete : undefined;
		let baseline = savedNutrition;
		const keepBaseline = (next: typeof baseline) => {
			baseline = next;
			if (form === nutrition) savedNutrition = next;
		};
		trackOffEvent('contribution', 'edit_started');

		try {
			console.group('Product added/edited');
			console.debug('Submitting', saving);
			const submittedOk = await addOrEditProductV2(fetch, {
				...saving,
				// Nutrition is saved separately through the v3 API below
				nutriments: undefined as unknown as Nutriments,
				comment: commentValue
			});
			console.debug('Submitted successfully: ', submittedOk);
			console.groupEnd();

			if (!submittedOk) {
				trackOffEvent('contribution', 'edit_failed');
				toastCtx.error($_('product.edit.toast.save_error'));
				return;
			}

			// The v2 save has just deleted the values the server held, so a retry has to send them all
			if (saving.no_nutrition_data) {
				// Show the columns that held values, or unticking the box would not send them
				for (const column of NUTRITION_COLUMNS) {
					if (Object.keys(baseline[column]).length > 0) form.shown[column] = true;
				}
				keepBaseline({ ...baseline, hundred: {}, serving: {} });
			}

			const nutritionUpdates = toInputSetUpdates(baseline, form);
			if (!saving.no_nutrition_data && nutritionUpdates.length > 0) {
				const nutritionResult = await updateNutritionV3(fetch, saving.code, nutritionUpdates);
				if (nutritionResult.error) {
					trackOffEvent('contribution', 'edit_failed');
					console.error(nutritionResult.error);
					console.groupEnd();
					toastCtx.error($_('product.edit.toast.save_error'));
					return;
				}
				// A later step can still fail and leave the user on the form
				keepBaseline(applyUpdates(baseline, nutritionUpdates));
				if (nutritionUpdates.some((update) => update.per !== 'serving')) {
					form.basisFixed = true;
				}
			}

			// Submit packaging data via V3 API
			const packagingTextField = `packaging_text_${saving.lang || 'en'}` as keyof Product;
			const packagingText = saving[packagingTextField] as unknown as string;
			if ((saving.packagings && saving.packagings.length > 0) || packagingText) {
				console.group('Packaging update (V3)');
				console.debug('Submitting packaging data');
				const packResult = await updatePackagingsV3(
					fetch,
					saving.code,
					saving.packagings || [],
					saving.packagings_complete,
					packagingText
				);
				if (packResult.error) {
					trackOffEvent('contribution', 'edit_failed');
					console.error('Packaging update failed:', packResult.error);
					console.groupEnd();
					toastCtx.error($_('product.edit.toast.save_error'));
					return;
				} else {
					console.debug('Packaging updated successfully');
				}
				console.groupEnd();
			}

			// Submit obsolete status via V3 API if it changed
			if (saving.obsolete !== originalObsolete) {
				console.group('Obsolete update (V3)');
				console.debug('Submitting obsolete status');
				const obsResult = await updateObsoleteStatusV3(
					fetch,
					saving.code,
					saving.obsolete === 'on' ? 'on' : ''
				);
				if (obsResult.error) {
					trackOffEvent('contribution', 'edit_failed');
					console.error('Obsolete status update failed:', obsResult.error);
					toastCtx.error(
						$_('product.moderator.obsolete_save_error', {
							default: 'Failed to update obsolete status. Please try again.'
						})
					);
					return;
				} else {
					console.debug('Obsolete status updated successfully');
					trackOffEvent(
						'contribution',
						'obsolete_status_updated',
						saving.obsolete === 'on' ? 'on' : 'off'
					);
				}
				console.groupEnd();
			}

			toastCtx.success($_('product.edit.toast.save_success'));
			trackOffEvent('contribution', 'edit_succeeded');
			// Awaited so that the page stays blocked until the product page replaces it
			await goto('/products/' + saving.code, {
				state: { currentStep: 0 }
			});
		} catch (err) {
			trackOffEvent('contribution', 'edit_failed');
			console.error('Error saving product:', err);
			toastCtx.error($_('product.edit.toast.save_error'));
		} finally {
			isSubmitting = false;
			isSaving = false;
		}
	}

	function addLanguage(code: string) {
		product = {
			...product,
			languages_codes: { ...product.languages_codes, [code]: 0 }
		};
	}

	function getIngredientsImage(language: string) {
		const productData = product;
		if (productData.code == null || productData.images == null) {
			return null;
		}

		const paddedBarcode = productData.code.toString().padStart(13, '0');
		const match = paddedBarcode.match(/^(.{3})(.{3})(.{3})(.*)$/);
		if (!match) {
			throw new Error('Invalid barcode format');
		}

		const path = `${match[1]}/${match[2]}/${match[3]}/${match[4]}`;
		const imageName = 'ingredients_' + language;
		const image = productData.images[imageName];

		if (!image) {
			return null;
		}

		const rev = (image as SelectedImage).rev;
		if (rev == null) {
			return null;
		}

		const filename = `${imageName}.${rev}.400.jpg`;
		return PRODUCT_IMAGE_URL(`${path}/${filename}`);
	}

	function getNutritionImage(language: string) {
		const productData = product;
		if (productData.code == null || productData.images == null) {
			return null;
		}

		const paddedBarcode = productData.code.toString().padStart(13, '0');
		const match = paddedBarcode.match(/^(.{3})(.{3})(.{3})(.*)$/);
		if (!match) {
			throw new Error('Invalid barcode format');
		}

		const path = `${match[1]}/${match[2]}/${match[3]}/${match[4]}`;
		const imageName = 'nutrition_' + language;
		const image = productData.images[imageName];

		if (!image) {
			return null;
		}

		const rev = (image as SelectedImage).rev;
		if (rev == null) {
			return null;
		}

		const filename = `${imageName}.${rev}.400.jpg`;
		return PRODUCT_IMAGE_URL(`${path}/${filename}`);
	}

	function getPackagingImage(language: string) {
		const productData = product;
		if (productData.code == null || productData.images == null) {
			return null;
		}

		const paddedBarcode = productData.code.toString().padStart(13, '0');
		const match = paddedBarcode.match(/^(.{3})(.{3})(.{3})(.*)$/);
		if (!match) {
			throw new Error('Invalid barcode format');
		}

		const path = `${match[1]}/${match[2]}/${match[3]}/${match[4]}`;
		const imageName = 'packaging_' + language;
		const image = productData.images[imageName];

		if (!image) {
			return null;
		}

		const rev = (image as SelectedImage).rev;
		if (rev == null) {
			return null;
		}

		const filename = `${imageName}.${rev}.400.jpg`;
		return PRODUCT_IMAGE_URL(`${path}/${filename}`);
	}

	// Determine if we're in add mode (new product) or edit mode (existing product)
	const isAddMode = $derived(productNotFound);

	$effect(() => {
		if (!isAddMode) {
			shortcutCtx.set('V', {
				description: $_('product.shortcuts.view_page'),
				action: () => {
					if (page.params.barcode) {
						goto(resolve('/products/[barcode]', { barcode: page.params.barcode }));
					}
				}
			});
		}

		return () => shortcutCtx.delete('V');
	});
</script>

{#if dev && !$userInfo}
	<div class="my-8 alert text-lg alert-warning" role="alert">
		<IconMdiAlert class="mr-2 h-6 w-6 shrink-0" />
		<div>
			<p>
				<strong>
					{$_('product.edit.dev_not_logged_in_title', { default: 'You are not logged in!' })}
				</strong>
				{$_('product.edit.dev_not_logged_in_body', {
					default: 'This means that the product will not be saved to the database.'
				})}
			</p>
			<p class="text-sm">
				{$_('product.edit.dev_not_logged_in_hint', {
					default:
						"We allow opening this page because you're in development mode, but the submit button will not work."
				})}
			</p>
		</div>
	</div>
{/if}

<SavingDialog open={isSaving} />

<div class="space-y-8">
	<!-- Super Title -->
	<div class="mt-4 mb-6 space-y-2 pt-2 text-center sm:mt-6">
		<h1 class="text-2xl font-semibold tracking-wide text-primary sm:text-3xl">
			{#if isAddMode}
				{$_('product.edit.add_product_title')}
			{:else}
				{$_('product.edit.edit_product_title')}
			{/if}
		</h1>
		<div class="mx-auto h-px w-16 bg-primary/20"></div>
		<p class="font-mono text-base tracking-wider text-base-content/60 sm:text-lg">
			{#if product.product_name}
				{product.product_name}
			{:else if product.product_name_en}
				{product.product_name_en}
			{:else}
				{page.params.barcode}
			{/if}
		</p>
	</div>

	{#if isAddMode}
		<AddProductForm
			bind:product
			bind:comment
			{addLanguage}
			{brandNames}
			{categoryNames}
			{countriesNames}
			languages={filteredLanguages}
			{getIngredientsImage}
			{getNutritionImage}
			{getPackagingImage}
			{isSubmitting}
			{labelNames}
			{originNames}
			{submit}
			{storeNames}
			{units}
			bind:nutrition
			{allergenNames}
			disableSubmit={dev && !$userInfo}
		/>
	{:else}
		<EditProductForm
			bind:comment
			bind:product
			bind:nutrition
			{isSubmitting}
			{getIngredientsImage}
			{getNutritionImage}
			{getPackagingImage}
			{submit}
			{addLanguage}
			{brandNames}
			{categoryNames}
			{countriesNames}
			{labelNames}
			{originNames}
			{storeNames}
			{units}
			{allergenNames}
			languages={filteredLanguages}
			onCorrectBarcode={handleBarcodeCorrection}
			onDeleteProduct={handleDeleteProduct}
			disableSubmit={dev && !$userInfo}
		/>
	{/if}
</div>
