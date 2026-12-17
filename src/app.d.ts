// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	/** ISO date of the last commit, set in vite.config.ts. */
	const __LAST_COMMIT__: string;

	namespace App {
		// interface Error {}
		interface Locals {
			admin?: boolean;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
