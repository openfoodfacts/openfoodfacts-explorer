import { describe, expect, it } from 'vitest';
import { frontmatterTitle, splitFrontmatter } from './frontmatter';

describe('splitFrontmatter', () => {
	it('reads the frontmatter and returns the body after it', () => {
		const { data, body } = splitFrontmatter('---\ntitle: Discover\n---\n\nContent here.');
		expect(data).toEqual({ title: 'Discover' });
		expect(body).toBe('\nContent here.');
	});

	it('handles Windows line endings', () => {
		const { data, body } = splitFrontmatter('---\r\ntitle: Qui sommes-nous\r\n---\r\nTexte');
		expect(data.title).toBe('Qui sommes-nous');
		expect(body).toBe('Texte');
	});

	it('leaves a file without frontmatter as it is', () => {
		expect(splitFrontmatter('# Title\n\nText')).toEqual({ data: {}, body: '# Title\n\nText' });
	});

	it('ignores frontmatter that is not a YAML mapping', () => {
		expect(splitFrontmatter('---\n- a\n- b\n---\nText').data).toEqual({});
		expect(splitFrontmatter('---\ntitle: [unclosed\n---\nText')).toEqual({
			data: {},
			body: 'Text'
		});
	});

	it('closes an empty frontmatter block at the first fence', () => {
		const source = '---\n---\nVisible body\n\n---\nAfter break';
		expect(splitFrontmatter(source)).toEqual({
			data: {},
			body: 'Visible body\n\n---\nAfter break'
		});
	});

	it('does not treat a thematic break in the body as frontmatter', () => {
		const source = 'Intro\n\n---\n\nMore';
		expect(splitFrontmatter(source)).toEqual({ data: {}, body: source });
	});
});

describe('frontmatterTitle', () => {
	it('returns a trimmed string title', () => {
		expect(frontmatterTitle({ title: '  Data ' })).toBe('Data');
	});

	it('returns null for a missing, empty or non-string title', () => {
		expect(frontmatterTitle({})).toBeNull();
		expect(frontmatterTitle({ title: ' ' })).toBeNull();
		expect(frontmatterTitle({ title: 3 })).toBeNull();
	});
});
