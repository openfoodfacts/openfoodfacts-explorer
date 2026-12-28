export const LIT_SSR_STATE_ATTRIBUTE = 'data-lit-ssr';

type LitElementProps = Record<string, unknown>;

export function serializeLitSsrState(props: LitElementProps): string {
	try {
		return encodeURIComponent(JSON.stringify(props));
	} catch {
		// Non-serializable state skips SSR; the client wrapper still applies its properties.
		return '';
	}
}

export function parseLitSsrState(encoded: string): LitElementProps {
	const value: unknown = JSON.parse(decodeURIComponent(encoded));
	if (value === null || typeof value !== 'object' || Array.isArray(value)) {
		throw new Error('Invalid Lit SSR state');
	}
	return value as LitElementProps;
}
