<script lang="ts">
	import { _ } from '#lib/i18n/index.js';

	/** Blocks the page while a save is in progress, so nothing can be edited and then lost */
	let { open }: { open: boolean } = $props();

	let dialog: HTMLDialogElement;

	$effect(() => {
		if (open) dialog.showModal();
		else dialog.close();
	});
</script>

<!-- Only the app closes it: the browser may ignore closedby and preventDefault on a second Esc -->
<dialog
	bind:this={dialog}
	class="modal"
	aria-labelledby="saving-title"
	closedby="none"
	oncancel={(e) => e.preventDefault()}
	onclose={() => open && dialog.showModal()}
>
	<div class="modal-box flex items-center justify-center gap-3">
		<span class="loading loading-md loading-spinner" aria-hidden="true"></span>
		<h1 id="saving-title" class="font-semibold">
			{$_('product.edit.saving', { default: 'Saving your changes…' })}
		</h1>
	</div>
</dialog>
