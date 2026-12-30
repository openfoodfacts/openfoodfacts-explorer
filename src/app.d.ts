// See https://kit.svelte.dev/docs/types#app

import type { ProductStateError } from '#lib/api.js';
import type { ServerTiming } from '#lib/server/timing.ts';

// for information about these interfaces
declare global {
	namespace App {
		interface Error {
			errors?: (ProductStateError | string)[];
			actions?: { label: string; url?: string }[];
		}
		interface Locals {
			timing: ServerTiming;
			/** Language of the page, set by the server hook. */
			lang: string;
		}
		interface PageData {
			/** Where to go after logout, without the location prefix. Set it on pages that need an account. */
			logoutRedirect?: string;
		}
		interface PageState {
			currentStep?: number;
		}
		// interface Platform {}
	}

	interface Window {
		_paq: string[][];
		L?: typeof import('leaflet');
	}
}

export {};
