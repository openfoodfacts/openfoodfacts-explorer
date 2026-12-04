import { describe, expect, it } from 'vitest';
import { getOpenSearchXml } from './opensearch';

describe('getOpenSearchXml', () => {
	it('points the search to the Explorer search page', () => {
		const xml = getOpenSearchXml('https://explorer.example.org', '/world-fr/search');

		expect(xml).toContain(
			'template="https://explorer.example.org/world-fr/search?q={searchTerms}"'
		);
	});

	it('has the name and icon of the site', () => {
		const xml = getOpenSearchXml('https://explorer.example.org', '/search');

		expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
		expect(xml).toContain('<ShortName>Open Food Facts</ShortName>');
		expect(xml).toContain('https://explorer.example.org/favicon.ico');
	});
});
