const hostAttributeNames = new Set([
	'accesskey',
	'autocapitalize',
	'autofocus',
	'class',
	'contenteditable',
	'dir',
	'draggable',
	'enterkeyhint',
	'exportparts',
	'hidden',
	'id',
	'inert',
	'inputmode',
	'is',
	'itemid',
	'itemprop',
	'itemref',
	'itemscope',
	'itemtype',
	'lang',
	'nonce',
	'part',
	'popover',
	'role',
	'slot',
	'spellcheck',
	'style',
	'tabindex',
	'title',
	'translate'
]);

type SplitWebComponentProps = {
	properties: Record<string, unknown>;
	attributes: Record<string, unknown>;
};

function isWebComponentHostAttribute(declared: readonly unknown[], name: string): boolean {
	if (name.startsWith('aria-') || name.startsWith('data-') || /^on[a-z]/i.test(name)) return true;

	if (declared.includes(name)) return false;
	return hostAttributeNames.has(name.toLowerCase());
}

/** `declared` lists the properties of the component. */
export function splitWebComponentProps(
	declared: readonly unknown[],
	props: Record<string, unknown>
): SplitWebComponentProps {
	const properties: Record<string, unknown> = {};
	const attributes: Record<string, unknown> = {};

	for (const [name, value] of Object.entries(props)) {
		if (name === '__proto__' || name === 'constructor' || name === 'prototype') continue;
		if (isWebComponentHostAttribute(declared, name)) attributes[name] = value;
		else if (declared.includes(name)) properties[name] = value;
	}

	return { properties, attributes };
}
