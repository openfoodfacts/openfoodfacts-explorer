import { sanitize } from 'isomorphic-dompurify';
import { get } from 'svelte/store';
import { STATIC_PAGES_BASE_URL } from '#lib/const.js';
import { _ } from '#lib/i18n/index.js';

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

const CARD_BUTTON = 'button rounded-lg max-sm:w-full max-sm:py-3 max-sm:text-sm';

/** Replace the embedded newsletter form with a button to it */
function linkToNewsletterForm(content: Element): void {
	const form = content.querySelector('.off-newsletter-promo iframe[src]');
	if (!form) return;
	const link = content.ownerDocument.createElement('a');
	link.href = form.getAttribute('src')!;
	link.className = `${CARD_BUTTON} mt-5`;
	link.textContent = get(_)('footer.links.newsletter', { default: 'Newsletter' });
	form.replaceWith(link);
}

const CARD = 'my-8 rounded-2xl border bg-linear-to-br p-5 shadow-md sm:p-8';
const PILL = 'inline-block rounded-full border px-3 py-1 text-xs font-bold uppercase';
const CARD_FOOTER = 'mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t pt-4 text-sm';
const PINK_LINE = 'border-pink-200 dark:border-pink-900';
const ORANGE_LINE = 'border-orange-200 dark:border-orange-900';

/** The main site's card look, whose own <style> blocks are dropped */
const DATA_PAGE_CLASSES = {
	'.off-api-donation-card': `${CARD} ${PINK_LINE} from-pink-50 to-pink-100 dark:from-base-200 dark:to-pink-950`,
	'.off-api-donation-badge': `${PILL} ${PINK_LINE} bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-200`,
	'.off-api-donation-title': 'mt-3 text-pink-900 dark:text-pink-200',
	'.off-api-donation-btn': `${CARD_BUTTON} mb-2 border-pink-600 sm:me-2`,
	'.off-api-donation-btn-primary': 'bg-pink-600 text-white',
	'.off-api-donation-btn-secondary':
		'bg-white text-pink-700 dark:bg-transparent dark:text-pink-200',
	'.off-api-donation-footer': `${CARD_FOOTER} ${PINK_LINE}`,
	'.off-newsletter-promo': `${CARD} ${ORANGE_LINE} from-orange-100/60 to-orange-200/60 dark:from-base-200 dark:to-orange-950`,
	'.off-newsletter-promo-tag': `${PILL} ${ORANGE_LINE} bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200`,
	'.off-newsletter-promo-title': 'mt-3',
	'.off-newsletter-promo-title .highlight': 'text-orange-800 dark:text-orange-300',
	'.off-newsletter-promo-features': 'marker:text-orange-600',
	'.off-newsletter-promo-trust': `${CARD_FOOTER} ${ORANGE_LINE}`
};

function adaptDataPage(content: Element): void {
	linkToNewsletterForm(content);
	// The filter needs the main site's scripts, and the icon column is empty there too
	content.querySelector('.grid-x:has(#sdkFilter)')?.remove();
	const iconColumn = '#sdkTable:has(td:first-child > i) tr > :first-child';
	for (const icon of content.querySelectorAll(iconColumn)) icon.remove();

	for (const [selector, classes] of Object.entries(DATA_PAGE_CLASSES)) {
		for (const element of content.querySelectorAll(selector)) {
			element.classList.add(...classes.split(' '));
		}
	}
}

export function extractStaticPageContent(
	page: string,
	base: string = STATIC_PAGES_BASE_URL
): string | null {
	// A <style> block would restyle the whole Explorer page, not just this content
	const body = sanitize(page, {
		USE_PROFILES: { html: true },
		ADD_TAGS: ['iframe'],
		FORBID_TAGS: ['style'],
		RETURN_DOM: true
	}) as HTMLElement;

	const content = body.querySelector('#main_column');
	if (!content) {
		return null;
	}

	makeSiteRelativeUrlsAbsolute(content, base);
	adaptDataPage(content);
	for (const iframe of content.querySelectorAll('iframe')) iframe.remove();
	// Add btn classes to buttons so they look like the rest of the site
	for (const button of content.querySelectorAll('a.button')) {
		button.classList.add('btn', 'btn-sm', 'btn-primary', 'not-prose', 'h-auto', 'py-2');
	}

	groupFaqByTopic(content);

	// Spacer paragraphs, empty titles and empty list items
	for (const block of content.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) {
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
