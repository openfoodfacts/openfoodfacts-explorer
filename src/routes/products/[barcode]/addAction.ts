import type { KnowledgePanels } from '#lib/api/knowledgepanels.js';
import { getEditActionHref } from '#lib/knowledgepanels/actions.js';

type Attribute = { status?: string; panel_id?: string };

/** The edit action that adds the data an unknown attribute is missing, if its panel offers one. */
export function getAddAction(
	attribute: Attribute,
	panels: KnowledgePanels,
	code: string
): { action: string; href: string } | undefined {
	if (attribute.status !== 'unknown' || attribute.panel_id == null) return undefined;
	const actions = (panels[attribute.panel_id]?.elements ?? []).flatMap((element) =>
		element.element_type === 'action' ? element.action_element.actions : []
	);
	// Photo actions are skipped: the server offers them even when the photo exists
	for (const action of actions) {
		const href = action.endsWith('_image') ? undefined : getEditActionHref(action, code);
		if (href != null) return { action, href };
	}
	return undefined;
}
