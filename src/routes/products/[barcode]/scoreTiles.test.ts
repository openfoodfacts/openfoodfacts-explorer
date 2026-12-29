import { describe, expect, it, vi } from 'vitest';
import type { KnowledgePanels } from '#lib/api/knowledgepanels.js';
import {
	expandKnowledgePanel,
	getScoreTilePanelHref,
	hasValidPanelTree,
	waitForCollapseTransitions
} from './scoreTiles.js';

const panelSet = (value: object) => value as KnowledgePanels;

const panels = panelSet({
	nutriscore_2023: { type: 'card', elements: [] },
	nova: { type: 'card', elements: [] },
	environmental_score: { type: 'card', elements: [] }
});

describe('getScoreTilePanelHref', () => {
	it.each(['nutriscore_2023', 'nova', 'environmental_score'])(
		'returns an in-page anchor for %s when present in panels',
		(panelId) => {
			expect(getScoreTilePanelHref(panelId, panels)).toBe(`#${panelId}`);
		}
	);

	it('returns undefined when panelId is missing or blank', () => {
		expect(getScoreTilePanelHref(undefined, panels)).toBeUndefined();
		expect(getScoreTilePanelHref('', panels)).toBeUndefined();
		expect(getScoreTilePanelHref('   ', panels)).toBeUndefined();
	});

	it('returns undefined when the panel is absent or nullish', () => {
		expect(getScoreTilePanelHref('missing_panel', panels)).toBeUndefined();
		expect(
			getScoreTilePanelHref('nova', { nova: null } as unknown as KnowledgePanels)
		).toBeUndefined();
	});

	it('ignores inherited prototype property names', () => {
		expect(getScoreTilePanelHref('toString', panels)).toBeUndefined();
		expect(getScoreTilePanelHref('constructor', panels)).toBeUndefined();
	});
});

function createCollapseStub(checked: boolean) {
	const dispatchEvent = vi.fn();
	const toggle = { checked, dispatchEvent };
	const collapse = {
		classList: { contains: (cls: string) => cls === 'collapse' },
		querySelector: (selector: string) =>
			selector === ':scope > input[type="checkbox"]' ? toggle : null,
		parentElement: null as unknown as HTMLElement | null
	};
	return { collapse, toggle, dispatchEvent };
}

describe('expandKnowledgePanel', () => {
	it('expands collapsed ancestor cards and the target panel, dispatching change events', () => {
		const outer = createCollapseStub(false);
		const inner = createCollapseStub(false);
		const target = {
			querySelector: (selector: string) =>
				selector === ':scope > .collapse' ? inner.collapse : null,
			parentElement: outer.collapse as unknown as HTMLElement
		} as unknown as HTMLElement;

		const opened = expandKnowledgePanel(target);

		expect(opened).toEqual([inner.collapse, outer.collapse]);
		expect(outer.toggle.checked).toBe(true);
		expect(outer.dispatchEvent).toHaveBeenCalledTimes(1);
		expect(outer.dispatchEvent.mock.calls[0][0]).toBeInstanceOf(Event);
		expect((outer.dispatchEvent.mock.calls[0][0] as Event).type).toBe('change');
		expect((outer.dispatchEvent.mock.calls[0][0] as Event).bubbles).toBe(true);

		expect(inner.toggle.checked).toBe(true);
		expect(inner.dispatchEvent).toHaveBeenCalledTimes(1);
	});

	it('does not re-dispatch change for already expanded collapses', () => {
		const outer = createCollapseStub(true);
		const target = {
			querySelector: () => null,
			parentElement: outer.collapse as unknown as HTMLElement
		} as unknown as HTMLElement;

		const opened = expandKnowledgePanel(target);

		expect(opened).toEqual([]);
		expect(outer.toggle.checked).toBe(true);
		expect(outer.dispatchEvent).not.toHaveBeenCalled();
	});
});

describe('waitForCollapseTransitions', () => {
	it('resolves immediately when no animations are running (e.g. reduced motion)', async () => {
		const collapse = {
			querySelector: () => null,
			getAnimations: () => []
		} as unknown as Element;

		await expect(waitForCollapseTransitions([collapse])).resolves.toBeUndefined();
	});

	it('waits for transitions on both the collapse and its direct collapse-content', async () => {
		vi.useFakeTimers();
		try {
			let resolveOuter!: () => void;
			let resolveContent!: () => void;
			const outerDone = new Promise<void>((resolve) => {
				resolveOuter = resolve;
			});
			const contentDone = new Promise<void>((resolve) => {
				resolveContent = resolve;
			});

			const content = {
				getAnimations: () => [{ finished: contentDone }]
			};
			const collapse = {
				querySelector: (selector: string) =>
					selector === ':scope > .collapse-content' ? content : null,
				getAnimations: () => [{ finished: outerDone }]
			} as unknown as Element;

			let settled = false;
			const wait = waitForCollapseTransitions([collapse]).then(() => {
				settled = true;
			});

			await vi.advanceTimersByTimeAsync(0);
			expect(settled).toBe(false);

			resolveOuter();
			await vi.advanceTimersByTimeAsync(0);
			expect(settled).toBe(false);

			resolveContent();
			await vi.advanceTimersByTimeAsync(0);
			await wait;
			expect(settled).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('hasValidPanelTree', () => {
	it('returns true for a valid panel tree rooted at root', () => {
		const validPanels = panelSet({
			root: {
				type: 'inline',
				elements: [{ element_type: 'panel', panel_element: { panel_id: 'nova' } }]
			},
			nova: { type: 'card', elements: [] }
		});
		expect(hasValidPanelTree(validPanels)).toBe(true);
	});

	it('returns false when root validation fails due to a cycle', () => {
		const cyclicPanels = panelSet({
			root: {
				type: 'inline',
				elements: [{ element_type: 'panel', panel_element: { panel_id: 'root' } }]
			},
			nova: { type: 'card', elements: [] }
		});
		expect(hasValidPanelTree(cyclicPanels)).toBe(false);
	});
});
