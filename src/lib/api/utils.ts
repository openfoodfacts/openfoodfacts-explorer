export function formBody(params: Record<string, string | null | undefined>) {
	const formBody = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value != null) {
			formBody.append(key, value);
		}
	}
	return formBody;
}

// Printable ASCII
const ALLOWED_CREDENTIALS_REGEX = /^[\x20-\x7E]*$/;

export function wrapFetchWithCredentials(
	fetch: typeof globalThis.fetch,
	url: URL
): { fetch: typeof globalThis.fetch; url: URL } {
	let wrappedFetch = fetch;
	if (url.username && url.password) {
		// URL stores credentials percent-encoded
		const username = decodeURIComponent(url.username);
		const password = decodeURIComponent(url.password);

		if (!ALLOWED_CREDENTIALS_REGEX.test(username) || !ALLOWED_CREDENTIALS_REGEX.test(password)) {
			throw new Error('Non-ASCII characters are not allowed in credentials');
		}
		// Basic auth splits username and password at the first colon
		if (username.includes(':')) {
			throw new Error('Colons are not allowed in the username');
		}

		wrappedFetch = async (input, init) => {
			const headers = new Headers(init?.headers);
			headers.set('Authorization', 'Basic ' + btoa(username + ':' + password));
			return fetch(input, { ...init, headers });
		};
	}

	const newUrl = new URL(url.toString());
	newUrl.username = '';
	newUrl.password = '';

	return { fetch: wrappedFetch, url: newUrl };
}
