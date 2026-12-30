<script lang="ts">
	import { splitWebComponentProps } from './splitWebComponentProps.js';
	import { LIT_SSR_STATE_ATTRIBUTE, serializeLitSsrState } from './ssrState.js';

	type RuntimeProps = {
		tag: string;
		litProperties: readonly string[];
		ssr?: boolean;
		[name: string]: unknown;
	};

	// Properties set before the element is registered are kept: Lit applies them on upgrade
	function applyLitElementProperties(node: HTMLElement, initial: Record<string, unknown>) {
		let current: Record<string, unknown> = {};

		function apply(next: Record<string, unknown>) {
			for (const name of Object.keys(current)) {
				if (!(name in next)) Reflect.set(node, name, undefined);
			}

			Object.assign(node, next);
			current = next;
			node.removeAttribute(LIT_SSR_STATE_ATTRIBUTE);
		}

		apply(initial);

		return { update: apply };
	}

	let { tag, litProperties, ssr = false, ...props }: RuntimeProps = $props();
	const splitProps = $derived(splitWebComponentProps(litProperties, props));
	const ssrState = $derived(ssr ? serializeLitSsrState(props) : '');
</script>

<svelte:element
	this={tag}
	{...splitProps.attributes}
	data-lit-ssr={ssrState || undefined}
	use:applyLitElementProperties={splitProps.properties}
></svelte:element>
