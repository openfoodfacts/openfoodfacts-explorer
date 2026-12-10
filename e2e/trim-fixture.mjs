// Reads an Open Food Facts v3 product response on stdin and writes a trimmed copy to stdout.
// Drops bulky or irrelevant fields (popularity data, contributor lists, recipe estimation, ...)
// so the checked-in fixture stays small and does not carry contributor usernames.
const DROP = [
	'popularity_tags',
	'popularity_key',
	'sources',
	'sources_fields',
	'recipe_estimator',
	'editors_tags',
	'editors',
	'correctors_tags',
	'checkers_tags',
	'informers_tags',
	'photographers_tags',
	'photographers',
	'contributors',
	'contributors_tags',
	'creator',
	'created_t',
	'last_editor',
	'last_modified_by',
	'last_image_dates_tags',
	'data_quality_tags',
	'data_quality_info_tags',
	'data_quality_warnings_tags',
	'data_quality_errors_tags',
	'data_quality_bugs_tags',
	'misc_tags',
	'states_tags',
	'states_hierarchy',
	'states',
	'ecoscore_data',
	'environmental_score_data',
	'nutriscore',
	'forest_footprint_data',
	'images'
];

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));

if (data.product) for (const key of DROP) delete data.product[key];

process.stdout.write(JSON.stringify(data, null, '\t') + '\n');
