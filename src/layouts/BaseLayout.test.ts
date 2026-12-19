import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { expect, test } from 'vitest';
import BaseLayout from './BaseLayout.astro';

async function render(props: { title: string; description: string; lang?: string }) {
	const container = await AstroContainer.create();
	return container.renderToString(BaseLayout, {
		props,
		slots: { default: '<h1>Hello</h1>' },
	});
}

test('renders the title, description and content inside main', async () => {
	const html = await render({ title: 'A title', description: 'A description' });

	expect(html).toContain('<title>A title</title>');
	expect(html).toContain('content="A description"');
	expect(html).toMatch(/<main[^>]*id="main"[^>]*>\s*<h1>Hello<\/h1>\s*<\/main>/);
});

test('defaults to English and accepts another language', async () => {
	const props = { title: 'A title', description: 'A description' };

	expect(await render(props)).toMatch(/<html[^>]*lang="en"/);
	expect(await render({ ...props, lang: 'fr' })).toMatch(/<html[^>]*lang="fr"/);
});
