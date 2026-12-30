import type { Folksonomy, FolksonomyTag } from '@openfoodfacts/openfoodfacts-nodejs';

export type RemoveFolksonomyTagResult = { removed: true } | { removed: false; error: unknown };

export async function removeFolksonomyTag(
	tag: FolksonomyTag,
	api: Pick<Folksonomy, 'removeTag'>
): Promise<RemoveFolksonomyTagResult> {
	const version = tag.version;
	if (version == null) {
		throw new Error('Tag version is null');
	}
	const error = await api.removeTag({ ...tag, version });
	if (error != null) {
		return { removed: false, error };
	}
	return { removed: true };
}
