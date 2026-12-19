import type { APIRoute } from 'astro';

// Every static page except the 404. Dynamic routes, such as [slug].astro, can't be
// listed from their file name: add their URLs here from the content collection.
const paths = Object.keys(import.meta.glob('./**/*.astro'))
	.filter((file) => file !== './404.astro' && !file.includes('['))
	.map((file) => file.replace(/^\./, '').replace(/\.astro$/, '/').replace(/\/index\/$/, '/'))
	.sort();

export const GET: APIRoute = ({ site }) => {
	const urls = paths.map((path) => `\t<url><loc>${new URL(path, site)}</loc></url>`);

	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`,
		{ headers: { 'Content-Type': 'application/xml' } },
	);
};
