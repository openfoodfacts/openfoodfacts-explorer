#!/usr/bin/env bash
# Re-records the product fixtures from the live Open Food Facts API.
# Run from the repository root:  bash e2e/record-fixtures.sh
# Data is from Open Food Facts (ODbL): https://world.openfoodfacts.org/terms-of-use
set -euo pipefail

API="https://world.openfoodfacts.org/api/v3/product"

# Record into temporary files and move them into place only when the whole pipeline succeeded,
# so a failed download never clobbers a committed fixture.
RICH_TMP="$(mktemp e2e/fixtures/.product-rich.XXXXXX)"
NOT_FOUND_TMP="$(mktemp e2e/fixtures/.product-not-found.XXXXXX)"
trap 'rm -f "$RICH_TMP" "$NOT_FOUND_TMP"' EXIT

# The same query the product page sends (src/routes/products/[barcode]/+page.ts).
QUERY="product_type=all&fields=all,knowledge_panels,categories_tags_en,brands_tags_en,labels_tags_en,origins_tags_en,stores_tags_en,countries_tags_en&knowledge_panels_client=web&activate_knowledge_panel_product_information=1&lc=en"

# A real product with many languages and a full set of knowledge panels (Nutella).
curl -sS --fail --max-time 60 "$API/3017620422003?$QUERY" \
	| node e2e/trim-fixture.mjs > "$RICH_TMP"
mv "$RICH_TMP" e2e/fixtures/product-rich.json

# What the API answers (HTTP 404) for a barcode that does not exist.
curl -sS --max-time 60 "$API/8000000000006?$QUERY" \
	| node e2e/trim-fixture.mjs > "$NOT_FOUND_TMP"
mv "$NOT_FOUND_TMP" e2e/fixtures/product-not-found.json

echo "Fixtures updated. Review the diff and update the assertions in e2e/*.e2e.ts if needed."
