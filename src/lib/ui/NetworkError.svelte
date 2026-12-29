<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
</script>

<div
	class="animate-in fade-in mx-auto w-full max-w-lg
	rounded-3xl border border-base-content/10
	bg-base-content/5 px-6 py-10 text-center
	duration-500 sm:px-12 sm:py-12"
>
	<!-- Network error icon -->
	<div
		class="mx-auto mb-6 flex h-20 w-20 items-center
		justify-center rounded-full bg-base-content/10"
		aria-hidden="true"
	>
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width="40"
			height="40"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="m2 2 20 20" />
			<path d="M8.5 16.5a5 5 0 0 1 7 0" />
			<path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
			<path d="M10.66 5c4.03-.36 8.12.92 11.34 3.82" />
			<path d="M5 12.86a10 10 0 0 1 5.17-2.7" />
			<path d="M19 12.86a10 10 0 0 0-2.16-1.64" />
			<path d="M12 20h.01" />
		</svg>
	</div>

	<!-- Error heading -->
	<h1 class="mb-4 text-2xl font-bold sm:text-4xl">
		{$_('errors.network.title')}
	</h1>

	<!-- Error message -->
	<p class="mb-6 text-base leading-relaxed text-base-content/70 sm:text-lg">
		{$_('errors.network.message')}
	</p>

	<!-- Divider -->
	<div class="my-6 border-t border-base-content/10"></div>

	<!-- Recovery instructions -->
	<p class="mb-6 text-sm leading-relaxed text-base-content/70 sm:text-base">
		{$_('errors.network.instructions')}
	</p>

	<!-- Status page button -->
	<a
		href="https://status.openfoodfacts.org/"
		target="_blank"
		rel="noopener noreferrer"
		class="btn h-auto min-h-12 w-full gap-2 py-3
		whitespace-normal btn-primary sm:w-auto"
	>
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width="20"
			height="20"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			class="shrink-0"
		>
			<path d="M3 12h4l3-8 4 16 3-8h4" />
		</svg>

		Open Food Facts Status Page

		<svg
			xmlns="http://www.w3.org/2000/svg"
			width="16"
			height="16"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			class="shrink-0"
		>
			<path d="M15 3h6v6" />
			<path d="m10 14 11-11" />
			<path
				d="M21 14v5a2 2 0 0 1-2 2H5
			a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"
			/>
		</svg>
	</a>
</div>
