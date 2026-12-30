<script lang="ts">
	import IconMdiHelpCircleOutline from '@iconify-svelte/mdi/help-circle-outline';
	import { _ } from '#lib/i18n/index.js';

	type Props = {
		text: string;
	};

	let { text }: Props = $props();

	const descriptionId = $props.id();

	// Escape hides the tooltip until the pointer or the focus comes back.
	// Reset on enter, not on leave: hiding the bubble can itself end the hover while focus remains.
	let dismissed = $state(false);

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') dismissed = true;
	}

	function reset() {
		dismissed = false;
	}

	const tooltipContentClasses = [
		'[&:before]:max-w-[160px]',
		'[&:before]:whitespace-pre-wrap',
		'[&:before]:break-words',
		'[&:before]:text-[0.65rem]',
		'[&:before]:p-1.5',
		'[&:before]:leading-tight',
		'[&:before]:sm:max-w-[180px]',
		'[&:before]:sm:text-xs',
		'[&:before]:sm:p-2',
		// DaisyUI makes the bubble ignore the pointer; let it be hovered, but only while open
		'[&:hover:before]:pointer-events-auto',
		'[&:not([data-tip]):after]:hidden'
	].join(' ');
</script>

<svelte:window onkeydown={handleKeydown} />

<div
	class="tooltip tooltip-top {tooltipContentClasses} z-50 tooltip-primary"
	data-tip={dismissed ? undefined : text}
	role="presentation"
	onmouseenter={reset}
	onfocusin={reset}
>
	<button
		type="button"
		class="btn h-5 min-h-0 w-5 rounded-full btn-ghost p-0 transition-colors duration-200 btn-xs hover:bg-primary/10"
		aria-label={$_('common.more_information', { default: 'More information' })}
		aria-describedby={descriptionId}
	>
		<IconMdiHelpCircleOutline
			class="h-4 w-4 text-primary transition-colors duration-200 hover:text-primary/70"
		/>
	</button>
	<span id={descriptionId} hidden>{text}</span>
	<!-- Fills the gap between the icon and the bubble so the pointer can cross it -->
	<span
		class="absolute bottom-full left-1/2 hidden h-2 w-40 -translate-x-1/2 sm:w-[180px] [[data-tip]:hover>&]:block"
	></span>
</div>
