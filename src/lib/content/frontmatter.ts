import { parse } from 'yaml';

export type Frontmatter = Record<string, unknown>;

// The `??` tries an empty block first, so `---\n---` closes at once instead of at a later `---`
const FENCE = /^---\r?\n(?:([\s\S]*?)\r?\n)??---[ \t]*(?:\r?\n|$)/;

/**
 * Split a Markdown file into its YAML frontmatter and its body.
 * A file without a frontmatter block, or with one that isn't a YAML mapping, gives `{}`.
 */
export function splitFrontmatter(source: string): { data: Frontmatter; body: string } {
	const match = FENCE.exec(source);
	if (!match) return { data: {}, body: source };

	let data: unknown;
	try {
		data = parse(match[1] ?? '');
	} catch {
		data = null;
	}

	const isMapping = typeof data === 'object' && data !== null && !Array.isArray(data);
	return { data: isMapping ? (data as Frontmatter) : {}, body: source.slice(match[0].length) };
}

/** The page title from frontmatter, if it is a non-empty string */
export function frontmatterTitle(data: Frontmatter): string | null {
	const title = data.title;
	return typeof title === 'string' && title.trim() !== '' ? title.trim() : null;
}
