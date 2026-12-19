// Plain JavaScript: type-checking Node imports would need @types/node.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

let outDir;
let html;
let headers;

// Builds the site afresh, so a stale dist/ can't make these tests pass.
beforeAll(() => {
	outDir = mkdtempSync(join(tmpdir(), 'security-headers-'));
	execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', outDir], {
		env: { ...process.env, NODE_ENV: 'production' },
		stdio: 'pipe',
	});
	html = readFileSync(join(outDir, 'index.html'), 'utf8');
	headers = parseHeaders(readFileSync(join(outDir, '_headers'), 'utf8'));
}, 60_000);

afterAll(() => {
	if (outDir) rmSync(outDir, { recursive: true, force: true });
});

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

/** Reads the page's CSP <meta> tag into { directive: [sources] }. */
function readCsp() {
	const meta = html.match(/<meta http-equiv="content-security-policy" content="([^"]*)"/i);
	expect(meta, 'the home page has no CSP <meta> tag').not.toBeNull();

	const directives = meta[1].replaceAll('&#39;', "'").split(';').map((part) => part.trim());
	return Object.fromEntries(
		directives.filter(Boolean).map((directive) => {
			const [name, ...sources] = directive.split(/\s+/);
			return [name, sources];
		}),
	);
}

test('the home page has a strict CSP', () => {
	const csp = readCsp();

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

test('the CSP allows every inline style and script on the home page', () => {
	const csp = readCsp();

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
