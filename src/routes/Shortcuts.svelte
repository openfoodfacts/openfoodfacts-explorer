<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import type { Shortcut } from '#lib/stores/shortcuts.js';
	import { onMount } from 'svelte';

	let helpModal: HTMLDialogElement;

	let { shortcuts }: { shortcuts: Map<string, Shortcut> } = $props();

	// Parse event to combo string
	function getCombo(event: KeyboardEvent): string {
		let combo = '';
		if (event.ctrlKey) combo += 'Ctrl+';
		if (event.shiftKey) combo += 'Shift+';
		if (event.altKey) combo += 'Alt+';
		if (event.metaKey) combo += 'Meta+';
		combo += event.key.length === 1 ? event.key.toUpperCase() : event.key;
		return combo;
	}

	/**
	 * Checks if the given element is an editable target.
	 *
	 * @param {HTMLElement | null} el - The element to check.
	 * @return {boolean} Whether the element is editable.
	 */
	function isEditableTarget(el: HTMLElement | null): boolean {
		return (
			el !== null &&
			(el instanceof HTMLInputElement ||
				el instanceof HTMLTextAreaElement ||
				el instanceof HTMLSelectElement ||
				el.isContentEditable)
		);
	}

	onMount(() => {
		const keyDownListener = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				if (helpModal.open) {
					helpModal.close();
					return;
				}

				if (event.defaultPrevented) return;

				// Blur the active field so the user returns to shortcut mode
				if (isEditableTarget(document.activeElement as HTMLElement)) {
					(document.activeElement as HTMLElement).blur();
				}

				return;
			}

			// A modal dialog makes the page inert, so its shortcuts must not act either
			if (document.querySelector('dialog:modal')) return;

			// Ignore if user is typing in an input field
			if (isEditableTarget(event.target as HTMLElement)) return;

			const combo = getCombo(event);
			shortcuts.forEach((shortcut, key) => {
				if (combo === key.replace('?', '?')) {
					shortcut.action();
				}
			});
		};

		window.addEventListener('keydown', keyDownListener);
		return () => {
			window.removeEventListener('keydown', keyDownListener);
		};
	});

	export function show() {
		helpModal.showModal();
	}
</script>

<!-- Open the modal using ID.showModal() method -->
<dialog id="my_modal_1" class="modal" bind:this={helpModal}>
	<div class="modal-box">
		<h3 class="mb-4 text-lg font-bold">
			{$_('help.shortcuts_title', { default: 'Keyboard Shortcuts' })}
		</h3>

		<div class="grid grid-cols-2 gap-2">
			{#each shortcuts as [combo, shortcut] (combo)}
				<span class="font-mono">
					{#each combo.split('+') as key, i (key)}
						{#if i > 0}<span class="mx-1">+</span>{/if}<kbd class="kbd">{key}</kbd>
					{/each}
				</span>

				<span class="ml-2">{shortcut.description}</span>
			{/each}
		</div>

		<div class="modal-action">
			<form method="dialog">
				<button class="btn">{$_('help.close', { default: 'Close' })}</button>
			</form>
		</div>
	</div>
</dialog>
