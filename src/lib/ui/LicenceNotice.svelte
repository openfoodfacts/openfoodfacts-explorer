<script lang="ts">
	import { _ } from '#lib/i18n/index.js';

	let links = $derived({
		data_licence: {
			href: 'https://opendatacommons.org/licenses/dbcl/1.0/',
			label: $_('product.edit.data_licence', { default: 'Database Contents License 1.0' })
		},
		photo_licence: {
			href: 'https://creativecommons.org/licenses/by-sa/3.0/',
			label: $_('product.edit.photo_licence', {
				default: 'Creative Commons Attribution - ShareAlike 3.0'
			})
		}
	});

	// Split the sentence around the links so translators keep the whole sentence.
	let parts = $derived(
		$_('product.edit.licence_notice', {
			default:
				'By adding information, data and/or images, you agree to irrevocably place your contribution under the {data_licence} for information and data, and under the {photo_licence} for images.',
			values: { data_licence: '{data_licence}', photo_licence: '{photo_licence}' }
		}).split(/\{(data_licence|photo_licence)\}/)
	);
</script>

<p class="text-sm text-base-content/70">
	{#each parts as part, i (i)}
		{@const link = links[part as keyof typeof links]}
		{#if link}
			<a class="link" href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
		{:else}
			{part}
		{/if}
	{/each}
</p>
