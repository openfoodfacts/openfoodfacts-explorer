import type { KnowledgePanels } from '#lib/api/knowledgepanels.js';
import type { WebsiteFlavor } from '#lib/flavor.js';
import { validatePanelTree } from '#lib/knowledgepanels/validatePanelTree.js';

/** Attribute IDs to highlight for each Open Facts product flavor, in display order. */
export const SCORE_TILE_IDS: Record<WebsiteFlavor, readonly string[]> = {
	food: ['nutriscore', 'nova', 'ecoscore'],
	beauty: [],
	petfood: [],
	product: []
};

const PRODUCT_PANEL_ROOTS: readonly string[] = ['root'];

/** Match the root selection and tree validation used by `Panels.svelte` on the product page. */
export function hasValidPanelTree(panels: KnowledgePanels): boolean {
	const rootIds = Object.entries(panels)
		.filter(
			([id, panel]) =>
				PRODUCT_PANEL_ROOTS.includes(id) ||
				(panel?.type != null && PRODUCT_PANEL_ROOTS.includes(panel.type))
		)
		.map(([id]) => id);
	return validatePanelTree(panels, rootIds).valid;
}

/** Return the in-page anchor for a score tile's knowledge panel when that panel is present. */
export function getScoreTilePanelHref(
	panelId: string | undefined,
	panels: KnowledgePanels
): string | undefined {
	const id = panelId?.trim();
	if (!id || !Object.hasOwn(panels, id) || panels[id] == null) return undefined;
	return `#${id}`;
}

/**
 * Expand collapsed ancestor knowledge panel cards (e.g. Health/Environment)
 * and the target panel accordion itself so hash navigation can reveal and scroll to it.
 * Returns the collapse elements that were toggled open.
 */
export function expandKnowledgePanel(target: HTMLElement): Element[] {
	const collapses: Element[] = [];
	const targetCollapse = target.querySelector(':scope > .collapse');
	if (targetCollapse) collapses.push(targetCollapse);

	let node: HTMLElement | null = target.parentElement;
	while (node) {
		if (node.classList.contains('collapse')) collapses.push(node);
		node = node.parentElement;
	}

	const opened: Element[] = [];
	for (const collapse of collapses) {
		const toggle = collapse.querySelector<HTMLInputElement>(':scope > input[type="checkbox"]');
		if (toggle && !toggle.checked) {
			toggle.checked = true;
			toggle.dispatchEvent(new Event('change', { bubbles: true }));
			opened.push(collapse);
		}
	}
	return opened;
}

const MAX_COLLAPSE_TRANSITION_MS = 500;

/**
 * Wait for DaisyUI `.collapse` and `.collapse-content` CSS transitions to finish.
 * Resolves immediately when no transitions are running (e.g. prefers-reduced-motion).
 */
export async function waitForCollapseTransitions(collapses: Element[]): Promise<void> {
	const targets = collapses.flatMap((collapse) => {
		const content = collapse.querySelector(':scope > .collapse-content');
		return content ? [collapse, content] : [collapse];
	});
	const animations = targets.flatMap((el) =>
		typeof el.getAnimations === 'function' ? el.getAnimations() : []
	);
	if (animations.length === 0) return;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<void>((resolve) => {
		timer = setTimeout(resolve, MAX_COLLAPSE_TRANSITION_MS);
	});
	try {
		await Promise.race([
			Promise.allSettled(animations.map((animation) => animation.finished)),
			timeout
		]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
	}
}
