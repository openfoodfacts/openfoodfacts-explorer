import { sanitize } from 'isomorphic-dompurify';
import { STATIC_PAGES_BASE_URL } from '#lib/const.js';

export function getStaticPageUrl(id: string, language: string, contentOnly = false): URL {
	const url = new URL(`/${id}`, STATIC_PAGES_BASE_URL);
	if (url.origin !== new URL(STATIC_PAGES_BASE_URL).origin) {
		throw new Error('Invalid static page ID');
	}
	url.searchParams.set('lc', language);
	if (contentOnly) url.searchParams.set('content_only', '1');
	return url;
}

function resolvePageRelativeUrl(value: string, base: string): string {
	if (
		!value ||
		value.startsWith('#') ||
		value.startsWith('//') ||
		/^[a-z][a-z\d+.-]*:/i.test(value)
	) {
		return value;
	}
	return new URL(value, base).href;
}

function resolveSrcset(srcset: string, base: string): string {
	// A URL may contain commas (for example, in a data URL). Only trailing commas
	// or commas after a descriptor separate candidates.
	const candidateUrl = /[^\t\n\f\r ,][^\t\n\f\r ]*/g;
	const candidates: string[] = [];
	let match: RegExpExecArray | null;
	while ((match = candidateUrl.exec(srcset)) !== null) {
		const url = match[0].replace(/,+$/, '');
		let descriptor = '';
		if (url === match[0]) {
			const end = srcset.indexOf(',', candidateUrl.lastIndex);
			const next = end === -1 ? srcset.length : end;
			descriptor = srcset.slice(candidateUrl.lastIndex, next);
			candidateUrl.lastIndex = next;
		}
		candidates.push(resolvePageRelativeUrl(url, base) + descriptor);
	}
	return candidates.join(', ');
}

/** Resolve page-relative URLs against the source page so they work in the Explorer page */
export function makeSiteRelativeUrlsAbsolute(content: Element, base: string): void {
	for (const [selector, attribute] of [
		['a[href]', 'href'],
		['img[src]', 'src']
	]) {
		for (const element of content.querySelectorAll(selector)) {
			const value = element.getAttribute(attribute);
			if (value) element.setAttribute(attribute, resolvePageRelativeUrl(value, base));
		}
	}

	for (const element of content.querySelectorAll('picture source[srcset], img[srcset]')) {
		const srcset = element.getAttribute('srcset');
		if (srcset) element.setAttribute('srcset', resolveSrcset(srcset, base));
	}
}

// Controls that only work with the main site's scripts
const FAQ_CONTROLS =
	'.faq-search-box, .faq-pills-container, .faq-counter-text, .faq-toolbar button, .faq-summary-actions, .faq-feedback, .faq-empty-state';

/** Group the FAQ questions into one titled section per topic, each question a collapsible card */
function groupFaqByTopic(content: Element): void {
	const faq = content.querySelector('.faq-wrapper');
	if (!faq) return;
	content.replaceChildren(...faq.childNodes);
	for (const control of content.querySelectorAll(FAQ_CONTROLS)) control.remove();

	let section: Element | undefined;
	let topic: string | null = null;
	for (const card of content.querySelectorAll('.faq-card')) {
		const badge = card.querySelector('.faq-category-badge');
		if (!section || card.getAttribute('data-category') !== topic) {
			topic = card.getAttribute('data-category');
			section = content.ownerDocument.createElement('section');
			const title = content.ownerDocument.createElement('h2');
			title.textContent = badge?.textContent?.trim() ?? '';
			section.append(title);
			card.before(section);
		}
		badge?.remove();
		section.append(card);

		card.classList.add('mb-2', 'scroll-mt-20');
		card.querySelector('details')?.classList.add('collapse', 'collapse-arrow', 'bg-base-200');
		card.querySelector('summary')?.classList.add('collapse-title', 'not-prose', 'font-semibold');
		card.querySelector('.faq-answer')?.classList.add('collapse-content');
	}

	content.querySelector('.faq-tool-btn')?.classList.add('text-sm');
	for (const link of content.querySelectorAll('.faq-footer-btn')) {
		link.classList.add('btn', 'btn-sm', 'btn-outline', 'not-prose', 'me-2', 'mb-2');
	}
}

export function extractStaticPageContent(
	page: string,
	base: string = STATIC_PAGES_BASE_URL
): string | null {
	// A <style> block would restyle the whole Explorer page, not just this content
	const body = sanitize(page, {
		USE_PROFILES: { html: true },
		FORBID_TAGS: ['style'],
		RETURN_DOM: true
	}) as HTMLElement;

	const content = body.querySelector('#main_column');
	if (!content) {
		return null;
	}

	makeSiteRelativeUrlsAbsolute(content, base);
	// Add btn classes to buttons so they look like the rest of the site
	for (const button of content.querySelectorAll('a.button')) {
		button.classList.add('btn', 'btn-sm', 'btn-primary', 'not-prose', 'h-auto', 'py-2');
	}

	groupFaqByTopic(content);

	// Spacer paragraphs and empty titles the main site hides with its own CSS
	for (const block of content.querySelectorAll('p, h1, h2, h3, h4, h5, h6')) {
		if (!block.textContent?.trim() && !block.querySelector('img')) {
			block.remove();
		}
	}
	return content.innerHTML;
}

export async function getStaticPageContent(
	fetch: typeof window.fetch,
	id: string,
	language: string
): Promise<string | null> {
	const sourcePageUrl = getStaticPageUrl(id, language).href;
	let base = sourcePageUrl;
	const page = await fetch(getStaticPageUrl(id, language, true), {
		signal: AbortSignal.timeout(5000)
	})
		.then((response) => {
			if (!response.ok) return null;
			base = response.url || sourcePageUrl;
			return response.text();
		})
		.catch(() => null);
	return page === null ? null : extractStaticPageContent(page, base);
}
