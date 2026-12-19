/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

export default getViteConfig({
	test: {
		// Keeps Vitest out of drafts/, which is a separate private repo.
		include: ['src/**/*.test.ts', 'tests/**/*.test.js'],
	},
});
