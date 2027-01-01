<script lang="ts">
	import { browser } from '$app/env';
	import { onMount } from 'svelte';
	import type { Spec, View } from 'vega';
	import type { TopLevelSpec } from 'vega-lite';

	import * as compat from '#lib/compat.js';
	import { preferences } from '#lib/settings.js';
	import { patchMarksForDarkMode, withReadableBandLabels } from './vega-spec.js';
	import { findBandAxis, keepLabelsReadable } from './label-fitting.js';

	type Props = { spec: Spec | TopLevelSpec; title?: string; height?: number };
	let { spec, title, height }: Props = $props();
	let chartContainer: HTMLDivElement | undefined = $state();
	let isLoading = $state(true);
	let error = $state<string | null>(null);

	let isSystemDark = $state(false);

	let darkMode = $derived(
		$preferences.theme === 'dark' || ($preferences.theme === 'system' && isSystemDark)
	);

	let previousView: View | undefined;
	let renderToken = 0;

	function getDarkModeConfig() {
		const style = getComputedStyle(document.documentElement);
		const labelColor = style.getPropertyValue('--color-base-content').trim();
		const gridColor = style.getPropertyValue('--color-base-300').trim();

		return {
			background: 'transparent',
			axis: {
				domainColor: labelColor,
				gridColor,
				labelColor,
				tickColor: labelColor,
				titleColor: labelColor
			},
			legend: { labelColor, titleColor: labelColor },
			title: { color: labelColor },
			view: { stroke: 'transparent' }
		};
	}

	async function updateSpec(spec: Spec | TopLevelSpec, isDark: boolean) {
		// Only run in the browser with a valid chart container and spec
		if (!browser || !chartContainer || !spec) return;

		// Increment the render token to track the current render cycle
		const token = ++renderToken;
		// Every time we finish an async operation, we check if the token is
		// stale to avoid race conditions
		const isStale = () => token !== renderToken;

		// Dynamically import Vega and Vega-Lite
		const vega = await import('vega');
		if (isStale()) return;

		isLoading = true;
		error = null;

		const isVegaLiteSpec = (spec: Spec | TopLevelSpec): spec is TopLevelSpec =>
			spec.$schema?.includes('vega-lite') ?? false;

		const compileVegaSpec = async (spec: Spec | TopLevelSpec) => {
			if (isVegaLiteSpec(spec)) {
				const vegaLite = await import('vega-lite');
				return vegaLite.compile(spec).spec;
			}
			return spec;
		};

		try {
			// Compile the spec to a Vega spec if it's a Vega-Lite spec
			let compiledSpec = await compileVegaSpec(spec);
			if (isStale()) return;

			// Override the compiled spec with height and title if provided
			if (height) compiledSpec = { ...compiledSpec, height };
			if (title) compiledSpec = { ...compiledSpec, title: undefined };

			// Apply readable band labels to the compiled spec
			const bandScales = new Set(
				(compiledSpec.scales ?? []).filter((s) => s.type === 'band').map((s) => s.name)
			);
			compiledSpec = withReadableBandLabels(compiledSpec, bandScales);

			if (isDark) {
				const style = getComputedStyle(document.documentElement);
				const primaryColor = style.getPropertyValue('--color-primary').trim();

				const patchedMarks = patchMarksForDarkMode(compiledSpec.marks ?? [], primaryColor);

				compiledSpec = {
					...compiledSpec,
					marks: patchedMarks,
					config: {
						...compiledSpec.config,
						...getDarkModeConfig()
					}
				};
			}

			const runtime = vega.parse(compiledSpec);
			if (!runtime) {
				throw new Error('Failed to parse Vega spec');
			}

			// If there was a previous view, finalize it before creating a new one.
			previousView?.finalize();

			// Create a new Vega view
			const view = new vega.View(runtime, {
				renderer: 'svg',
				container: chartContainer,
				hover: true
			});
			previousView = view;

			// Render the chart
			await view.runAsync();
			if (isStale()) return;

			const bandAxis = findBandAxis(compiledSpec);
			if (bandAxis) {
				await keepLabelsReadable(view, bandAxis, isStale);
				if (isStale()) return;
			}
			isLoading = false;
		} catch (err) {
			if (isStale()) return;
			console.error('Chart rendering error:', err);
			error = err instanceof Error ? err.message : 'Chart failed to load';
			isLoading = false;
		}
	}

	onMount(() => {
		const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

		isSystemDark = mediaQuery.matches;

		const handler = (e: MediaQueryListEvent) => {
			isSystemDark = e.matches;
		};

		compat.addMediaQueryListener(mediaQuery, handler);

		return () => {
			compat.removeMediaQueryListener(mediaQuery, handler);
			renderToken++;
			previousView?.finalize();
		};
	});

	$effect(() => {
		if (browser) {
			updateSpec(spec, darkMode);
		}
	});
</script>

<div class="mb-4">
	{#if title}
		<h3 class="mb-2 text-lg font-semibold">{title}</h3>
	{/if}
	<div bind:this={chartContainer} class="vega-chart relative w-full">
		{#if isLoading}
			<div class="flex h-32 items-center justify-center">
				<div class="loading loading-md loading-spinner"></div>
				<span class="ml-2">Loading chart...</span>
			</div>
		{/if}
		{#if error}
			<div class="rounded border border-error/20 bg-error/10 p-4 text-error">
				<p class="font-semibold">Chart Error:</p>
				<p class="text-sm">{error}</p>
			</div>
		{/if}
	</div>
</div>

<style>
	:global(.vega-chart svg) {
		width: 100%;
		height: auto;
		display: block;
	}
</style>
