// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
	site: 'https://oluekundayo.com',
	security: {
		// Astro adds script-src and style-src itself, with hashes for each page.
		// frame-ancestors only works as an HTTP header, so it is in public/_headers.
		csp: {
			directives: [
				"default-src 'self'",
				"object-src 'none'",
				"base-uri 'self'",
				"form-action 'self'",
			],
		},
	},
});
