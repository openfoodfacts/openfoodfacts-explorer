<script lang="ts">
	import { onMount } from 'svelte';

	type Props = {
		src?: string;
		alt?: string;
		zoom?: number;
		translation?: { x: number; y: number };
		rotation?: number;
		minzoom?: number;
		maxzoom?: number;
		onload?: (event: Event) => void;
		onerror?: (event: Event) => void;
	};
	let {
		src,
		alt,
		zoom = $bindable(1),
		rotation = $bindable(0),
		translation = $bindable({ x: 0, y: 0 }),
		minzoom = 1,
		maxzoom = 3,
		onload,
		onerror
	}: Props = $props();

	let containerEl: HTMLElement | undefined;

	let isDragging = $state(false);
	// Which input started the current drag. Used so the mouse buttons=0 end-drag path only runs
	// for mouse-initiated drags; otherwise a mouse move with no button pressed during a touch drag
	// on a hybrid device would clear the shared isDragging flag and freeze the touch pan.
	let dragPointer = $state<'mouse' | 'touch' | null>(null);
	let prev = $state({ x: 0, y: 0 });

	onMount(() => {
		const wheelListener = (e: WheelEvent) => {
			e.preventDefault();
			if (e.deltaY < 0) {
				zoom = Math.min(zoom + 0.1, maxzoom);
			} else {
				zoom = Math.max(zoom - 0.1, minzoom);
			}
		};

		const mouseDownListener = (e: MouseEvent) => {
			isDragging = true;
			dragPointer = 'mouse';
			prev = { x: e.clientX, y: e.clientY };
		};

		const touchStartListener = (e: TouchEvent) => {
			if (e.touches.length === 1) {
				isDragging = true;
				dragPointer = 'touch';
				prev = { x: e.touches[0].clientX, y: e.touches[0].clientY };
			}
		};

		const mouseMoveListener = (e: MouseEvent) => {
			// Only a mouse-owned drag reads this listener. A touch drag also sets
			// isDragging, and on a hybrid device a bare mouse move during a touch
			// drag would otherwise reach the pan math below with e.clientX/Y
			// measured against prev's touch coordinates, jumping the image.
			if (!isDragging || dragPointer !== 'mouse') {
				return;
			}
			// If the button was released without a mouseup reaching us (released
			// outside the browser viewport, a context menu taking over the event,
			// or the primary button swapped away), e.buttons is 0 and the drag
			// should end on the next move the window sees.
			if (e.buttons === 0) {
				isDragging = false;
				dragPointer = null;
				return;
			}
			const dx = e.clientX - prev.x;
			const dy = e.clientY - prev.y;
			translation = { x: translation.x + dx, y: translation.y + dy };
			prev = { x: e.clientX, y: e.clientY };
		};

		const touchMoveListener = (e: TouchEvent) => {
			// Only a touch-owned drag may pan here. A mouse drag whose mouseup was missed
			// leaves isDragging set with prev at mouse coordinates, and a later one-finger
			// touch move would otherwise pan from that stale mouse point.
			if (isDragging && dragPointer === 'touch' && e.touches.length === 1) {
				const touch = e.touches[0];
				const dx = touch.clientX - prev.x;
				const dy = touch.clientY - prev.y;
				translation = { x: translation.x + dx, y: translation.y + dy };
				prev = { x: touch.clientX, y: touch.clientY };
			}
		};

		const mouseUpListener = () => {
			// Only a mouse-owned drag ends on mouseup: on a hybrid device a mouse release
			// during a touch pan must not clear the touch drag.
			if (dragPointer === 'mouse') {
				isDragging = false;
				dragPointer = null;
			}
		};

		const blurListener = () => {
			isDragging = false;
			dragPointer = null;
		};

		const touchEndListener = () => {
			isDragging = false;
			dragPointer = null;
		};

		containerEl?.addEventListener('wheel', wheelListener);
		containerEl?.addEventListener('mousedown', mouseDownListener);
		containerEl?.addEventListener('touchstart', touchStartListener);
		// Mouse events go to whatever is under the pointer, so listen on window: a drag that leaves
		// the image keeps panning and still ends when the button is released.
		window.addEventListener('mousemove', mouseMoveListener);
		window.addEventListener('mouseup', mouseUpListener);
		// Alt-Tab, switching browser windows, or a fullscreen handoff can take focus away mid-drag
		// without ever delivering a mouseup. Treat loss of window focus as the end of the drag.
		window.addEventListener('blur', blurListener);
		// Touch events keep targeting the element where the touch started, so the container
		// receives them even after the finger leaves it.
		containerEl?.addEventListener('touchmove', touchMoveListener);
		containerEl?.addEventListener('touchend', touchEndListener);
		// A touch the browser cancels never fires touchend
		containerEl?.addEventListener('touchcancel', touchEndListener);

		return () => {
			containerEl?.removeEventListener('wheel', wheelListener);
			containerEl?.removeEventListener('touchstart', touchStartListener);
			containerEl?.removeEventListener('mousedown', mouseDownListener);
			window.removeEventListener('mousemove', mouseMoveListener);
			window.removeEventListener('mouseup', mouseUpListener);
			window.removeEventListener('blur', blurListener);
			containerEl?.removeEventListener('touchmove', touchMoveListener);
			containerEl?.removeEventListener('touchend', touchEndListener);
			containerEl?.removeEventListener('touchcancel', touchEndListener);
		};
	});

	let style = $derived(
		`transform: translate(${translation.x}px, ${translation.y}px) scale(${zoom}) rotate(${rotation}deg);`
	);
</script>

<div
	class={[
		'relative flex h-full w-full max-w-full items-center justify-center overflow-hidden select-none',
		{ 'cursor-grab': !isDragging, 'cursor-grabbing': isDragging }
	]}
	bind:this={containerEl}
>
	<img
		class="pointer-events-none block h-full w-full object-contain"
		{src}
		{alt}
		{style}
		{onload}
		{onerror}
	/>
</div>
