import { mdsvex } from 'mdsvex';
import adapter from '@sveltejs/adapter-node';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	kit: {
		adapter: adapter(),
		// Origin checking is done in src/hooks.server.ts instead, so that
		// /hook/<token> can accept plain `curl -d "message"` posts from anywhere.
		csrf: { trustedOrigins: ['*'] }
	},
	preprocess: [mdsvex()],
	extensions: ['.svelte', '.svx']
};

export default config;
