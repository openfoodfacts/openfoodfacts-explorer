/** The OpenSearch description that lets browsers search Explorer from the address bar. */
export function getOpenSearchXml(origin: string, searchPath: string): string {
	const searchUrl = `${origin}${searchPath}?q={searchTerms}`;

	return `<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
	<ShortName>Open Food Facts</ShortName>
	<Description>Search food products on Open Food Facts</Description>
	<InputEncoding>UTF-8</InputEncoding>
	<Image width="16" height="16" type="image/x-icon">${origin}/favicon.ico</Image>
	<Url type="text/html" method="get" template="${searchUrl}" />
</OpenSearchDescription>
`;
}
