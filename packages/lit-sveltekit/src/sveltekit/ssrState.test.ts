import { describe, expect, it } from 'vitest';
import { parseLitSsrState, serializeLitSsrState } from './ssrState.js';

function encode(value: unknown): string {
	return encodeURIComponent(JSON.stringify(value));
}

describe('Lit SSR state', () => {
	it('round-trips nested JSON values and special characters', () => {
		const props = {
			product: { name: 'Crème "&" <script> 🍎', labels: ['organic'], quantity: null },
			showMatchTag: false,
			score: 0,
			'aria-label': '"Product" & more'
		};
		expect(parseLitSsrState(serializeLitSsrState(props))).toEqual(props);
	});

	it.each([null, [], ['value'], 'value', 42, true])(
		'rejects state that is not a record: %j',
		(state) => {
			expect(() => parseLitSsrState(encode(state))).toThrow('Invalid Lit SSR state');
		}
	);

	it.each(['', '%', '%E0%A4%A', encodeURIComponent('{')])(
		'rejects malformed URI encoding or JSON: %j',
		(encoded) => {
			expect(() => parseLitSsrState(encoded)).toThrow();
		}
	);

	it('skips serialization for circular state', () => {
		const props: Record<string, unknown> = {};
		props.self = props;
		expect(serializeLitSsrState(props)).toBe('');
	});

	it('skips serialization for values unsupported by JSON', () => {
		expect(serializeLitSsrState({ count: 1n })).toBe('');
	});
});
