// Plain JavaScript: type-checking Node imports would need @types/node.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

const SITE = 'https://oluekundayo.com';

let outDir;
let headers;

// Builds the site afresh, so a stale dist/ can't make these tests pass.
beforeAll(() => {
	outDir = mkdtempSync(join(tmpdir(), 'site-build-'));
	execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', outDir], {
		env: { ...process.env, NODE_ENV: 'production' },
		stdio: 'pipe',
	});
	headers = parseHeaders(readBuilt('_headers'));
}, 60_000);

afterAll(() => {
	if (outDir) rmSync(outDir, { recursive: true, force: true });
});

/** Reads a file from the built site. */
function readBuilt(file) {
	return readFileSync(join(outDir, file), 'utf8');
}

/** Parses _headers into { path: { header: value } }. */
function parseHeaders(text) {
	const rules = {};
	let path;
	for (const line of text.split('\n')) {
		if (!line.trim() || line.trim().startsWith('#')) continue;
		if (/^\s/.test(line)) {
			const colon = line.indexOf(':');
			rules[path][line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
		} else {
			path = line.trim();
			rules[path] ??= {};
		}
	}
	return rules;
}

/** Reads a page's CSP <meta> tag into { directive: [sources] }. */
function readCsp(html) {
	const meta = html.match(/<meta http-equiv="content-security-policy" content="([^"]*)"/i);
	expect(meta, 'the page has no CSP <meta> tag').not.toBeNull();

	const directives = meta[1].replaceAll('&#39;', "'").split(';').map((part) => part.trim());
	return Object.fromEntries(
		directives.filter(Boolean).map((directive) => {
			const [name, ...sources] = directive.split(/\s+/);
			return [name, sources];
		}),
	);
}

test.each(['index.html', '404.html'])('%s has a strict CSP', (page) => {
	const csp = readCsp(readBuilt(page));

	expect(csp).toMatchObject({
		'default-src': ["'self'"],
		'object-src': ["'none'"],
		'base-uri': ["'self'"],
		'form-action': ["'self'"],
	});
	expect(csp['script-src']).toContain("'self'");
	expect(csp['style-src']).toContain("'self'");

	// Rules out 'unsafe-inline', 'unsafe-eval' and every other site.
	for (const source of Object.values(csp).flat()) {
		expect(source).toMatch(/^'(self|none|sha256-[A-Za-z0-9+/]+=*)'$/);
	}
});

test.each(['index.html', '404.html'])('the CSP allows every inline style and script in %s', (page) => {
	const html = readBuilt(page);
	const csp = readCsp(html);

	for (const [, tag, attributes, content] of html.matchAll(/<(style|script)\b([^>]*)>(.*?)<\/\1>/gs)) {
		if (/\ssrc=/.test(attributes)) continue;
		const hash = createHash('sha256').update(content).digest('base64');
		expect(csp[`${tag}-src`]).toContain(`'sha256-${hash}'`);
	}
});

test('_headers sets every security header on all pages', () => {
	expect(headers['/*']).toMatchObject({
		'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
		'X-Content-Type-Options': 'nosniff',
		'Referrer-Policy': 'strict-origin-when-cross-origin',
		'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
		'Cross-Origin-Opener-Policy': 'same-origin',
		'Content-Security-Policy': "frame-ancestors 'none'",
		'X-Frame-Options': 'DENY',
	});
});

test('_headers caches hashed assets forever', () => {
	expect(headers['/_astro/*']).toMatchObject({
		'Cache-Control': 'public, max-age=31536000, immutable',
	});
});

test('the 404 page links home from its content', () => {
	expect(readBuilt('404.html')).toMatch(/<main\b.*<a href="\/"[^>]*>.*<\/main>/s);
});

test('robots.txt allows all crawlers and points to the sitemap', () => {
	const robots = readBuilt('robots.txt');

	expect(robots).toMatch(/^User-agent: \*\nAllow: \/$/m);
	expect(robots).not.toMatch(/^Disallow:/im);

	const sitemap = robots.match(/^Sitemap: (.+)$/m)?.[1];
	expect(sitemap).toBe(`${SITE}/sitemap.xml`);
	expect(readBuilt(new URL(sitemap).pathname)).toContain('<urlset');
});

test('the sitemap lists every page except the 404', () => {
	const listed = [...readBuilt('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
	const built = readdirSync(outDir, { recursive: true })
		.filter((file) => file.endsWith('.html') && file !== '404.html')
		.map((file) => `${SITE}/${file.replace(/index\.html$/, '')}`);

	expect(built).toContain(`${SITE}/`);
	expect(listed.sort()).toEqual(built.sort());
});
