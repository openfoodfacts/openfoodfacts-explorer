import type { Folksonomy, FolksonomyTag } from '@openfoodfacts/openfoodfacts-nodejs';

export type RemoveFolksonomyTagResult = { removed: true } | { removed: false; error: unknown };
export type UpdateFolksonomyTagResult = { updated: true } | { updated: false; error: unknown };

export async function updateFolksonomyTag(
	tag: FolksonomyTag,
	api: Pick<Folksonomy, 'putTag'>
): Promise<UpdateFolksonomyTagResult> {
	const error = await api.putTag(tag);
	if (error != null) {
		return { updated: false, error };
	}
	return { updated: true };
}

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
