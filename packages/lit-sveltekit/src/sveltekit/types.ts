import type { LitElement } from 'lit';
import type { HTMLAttributes } from 'svelte/elements';

type ElementOf<Tag extends string> = Tag extends keyof HTMLElementTagNameMap
	? HTMLElementTagNameMap[Tag]
	: HTMLElement;

type MethodKeys<Element> = {
	[Key in keyof Element]-?: Element[Key] extends (...args: never[]) => unknown ? Key : never;
}[keyof Element];

/** The component's own fields, without platform members and methods. None for other elements. */
type ComponentProperties<Element> = Element extends LitElement
	? Partial<Omit<Element, keyof LitElement | MethodKeys<Element>>>
	: object;

/** Component fields take precedence when they overlap with HTML attributes. */
export type WebComponentProps<Tag extends string, Own = ComponentProperties<ElementOf<Tag>>> = Own &
	Omit<HTMLAttributes<ElementOf<Tag>>, keyof Own | 'children'>;

/** Svelte wrapper props, including the wrapper-only SSR opt-in. */
export type WebComponentWrapperProps<Tag extends string> = Omit<WebComponentProps<Tag>, 'ssr'> & {
	ssr?: boolean;
};
