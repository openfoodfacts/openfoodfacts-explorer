<script lang="ts">
	import type { ClassValue } from 'svelte/elements';
	type Props = {
		src: string;
		alt?: string;
		class?: ClassValue;
	};
	let { src, alt, class: className }: Props = $props();
</script>

<div class={['relative overflow-hidden', className]}>
	<div class="absolute inset-0 overflow-hidden">
		<img
			{src}
			{alt}
			loading="lazy"
			class="h-full w-full scale-150 object-cover blur-sm"
			aria-hidden="true"
		/>
	</div>

	<div class="relative h-full w-full">
		<img {src} {alt} loading="lazy" class="h-full w-full object-contain" />
	</div>
</div>
