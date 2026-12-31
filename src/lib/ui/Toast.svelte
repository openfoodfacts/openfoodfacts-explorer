<script lang="ts">
	import { getToastCtx, type Toast } from '#lib/stores/toasts.js';
	import { fly } from 'svelte/transition';
	import { _ } from '#lib/i18n/index.js';

	import IconMdiCheckCircle from '@iconify-svelte/mdi/check-circle';
	import IconMdiCloseCircle from '@iconify-svelte/mdi/close-circle';
	import IconMdiAlert from '@iconify-svelte/mdi/alert';
	import IconMdiInformation from '@iconify-svelte/mdi/information';
	import IconMdiClose from '@iconify-svelte/mdi/close';

	const toastCtx = getToastCtx();

	const toastTypeClass: Record<Toast['type'], string> = {
		success: 'alert-success',
		error: 'alert-error',
		warning: 'alert-warning',
		info: 'alert-info'
	};

	const toastTypeIcon: Record<Toast['type'], typeof IconMdiCheckCircle> = {
		success: IconMdiCheckCircle,
		error: IconMdiCloseCircle,
		warning: IconMdiAlert,
		info: IconMdiInformation
	};

	function handleClose(toastId: string) {
		toastCtx.remove(toastId);
	}
</script>

<div class="toast toast-end toast-top z-50">
	{#each toastCtx.toasts as toastItem (toastItem.id)}
		{const Icon = $derived(toastTypeIcon[toastItem.type])}
		<div
			class={`alert max-w-sm shadow-lg ${toastTypeClass[toastItem.type]}`}
			transition:fly={{ x: 300, duration: 200 }}
			role="alert"
			aria-live="polite"
		>
			<div class="flex items-center gap-2">
				<Icon class="h-5 w-5 shrink-0" aria-hidden="true" />
				<span class="text-sm">{toastItem.message}</span>
				<button
					type="button"
					class="btn ml-2 btn-circle btn-ghost btn-xs"
					onclick={() => handleClose(toastItem.id)}
					aria-label={$_('common.close_notification', { default: 'Close notification' })}
				>
					<IconMdiClose class="h-4 w-4" aria-hidden="true" />
				</button>
			</div>
		</div>
	{/each}
</div>
