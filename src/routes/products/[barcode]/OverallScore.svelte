<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		score: number | null;
		matches: boolean;
		title: string;
		eyebrow?: string;
		subtitle?: string;
		linkLabel?: string;
		href?: string;
		action?: Snippet;
		children?: Snippet;
	};

	let { score, matches, title, eyebrow, subtitle, linkLabel, href, action, children }: Props =
		$props();

	let tone = $derived<'error' | 'info' | 'success' | 'warning'>(
		score == null ? 'info' : !matches || score < 25 ? 'error' : score >= 50 ? 'success' : 'warning'
	);
	const toneClasses = {
		error: { text: 'text-error', background: '[--score-accent:var(--color-error)]' },
		success: { text: 'text-success', background: '[--score-accent:var(--color-success)]' },
		warning: { text: 'text-warning', background: '[--score-accent:var(--color-warning)]' },
		info: { text: 'text-info', background: '[--score-accent:var(--color-info)]' }
	};
</script>

<div
	class={[
		'rounded-box bg-[color:color-mix(in_oklab,var(--score-accent)_5%,color-mix(in_oklab,var(--color-base-content)_5%,transparent))] p-4',
		toneClasses[tone].background
	]}
>
	<div class="flex flex-wrap items-center gap-3">
		{#if score == null}
			<div
				class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-info/15 text-lg font-bold text-[color-mix(in_oklab,var(--color-info)_55%,var(--color-base-content))]"
				aria-hidden="true"
			>
				?
			</div>
		{:else}
			<div
				class={[
					'radial-progress text-sm inset-ring-4 inset-ring-base-content/12 [--size:3rem] [--thickness:4px]',
					toneClasses[tone].text
				]}
				style="--value:{score}"
				role="progressbar"
				aria-valuenow={score}
				aria-valuemin="0"
				aria-valuemax="100"
				aria-label={title}
			>
				<span class="font-bold text-base-content">{score}</span>
			</div>
		{/if}
		<div class="min-w-0 flex-[1_1_8rem]">
			{#if eyebrow}
				<p class="text-xs text-base-content/70">{eyebrow}</p>
			{/if}
			<h2 class="text-base font-bold">{title}</h2>
			{#if subtitle}
				<span
					class={[
						'mt-1 badge border-0 badge-sm',
						score == null
							? 'bg-info/10 text-[color-mix(in_oklab,var(--color-info)_55%,var(--color-base-content))]'
							: 'bg-base-content/10'
					]}
				>
					{subtitle}
				</span>
			{/if}
		</div>
		{#if linkLabel && href}
			<a {href} class="text-sm font-semibold whitespace-nowrap text-secondary">
				{linkLabel}&nbsp;›
			</a>
		{/if}
		{@render action?.()}
	</div>
	{@render children?.()}
</div>
