<script lang="ts">
	import { _ } from '#lib/i18n/index.js';

	const DATA_LICENCE_URL = 'https://opendatacommons.org/licenses/dbcl/1.0/';
	const PHOTO_LICENCE_URL = 'https://creativecommons.org/licenses/by-sa/3.0/';

	// Split the sentence around the two links so translators keep the whole sentence.
	let parts = $derived(
		$_('product.edit.licence_notice', {
			values: { data_licence: '{data_licence}', photo_licence: '{photo_licence}' }
		}).split(/(\{data_licence\}|\{photo_licence\})/)
	);
</script>

<p class="text-sm text-base-content/70">
	{#each parts as part, i (i)}
		{#if part === '{data_licence}'}
			<a class="link" href={DATA_LICENCE_URL} target="_blank" rel="noopener noreferrer">
				{$_('product.edit.data_licence')}
			</a>
		{:else if part === '{photo_licence}'}
			<a class="link" href={PHOTO_LICENCE_URL} target="_blank" rel="noopener noreferrer">
				{$_('product.edit.photo_licence')}
			</a>
		{:else}
			{part}
		{/if}
	{/each}
</p>
