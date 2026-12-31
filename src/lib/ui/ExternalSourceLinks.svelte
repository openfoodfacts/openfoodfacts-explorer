<script lang="ts">
	import { _ } from '#lib/i18n/index.js';
	import type { ExternalSource } from '#lib/api/externalSources.js';
	import IconMdiOpenInNew from '@iconify-svelte/mdi/open-in-new';

	type Props = {
		source: ExternalSource;
		/** Classes for each link; the component has no wrapper element. */
		class?: string;
	};

	let { source, class: className }: Props = $props();
</script>

{#snippet externalLink(href: string, label: string)}
	<a {href} target="_blank" rel="noopener" class={className}>
		{label}
		<IconMdiOpenInNew class="h-3.5 w-3.5" aria-hidden="true" />
	</a>
{/snippet}

{#if source.provider_website}
	{@render externalLink(
		source.provider_website,
		$_('product.external_sources.provider_website', { default: 'Provider website' })
	)}
{/if}
{#if source.privacy_policy_url}
	{@render externalLink(
		source.privacy_policy_url,
		$_('product.external_sources.privacy_policy', { default: 'Privacy policy' })
	)}
{/if}
