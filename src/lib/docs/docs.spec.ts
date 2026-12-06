import { describe, expect, it } from 'vitest';
import { docs, getDoc, neighbours, renderDoc, searchDocs } from './index.js';

describe('docs', () => {
	it('loads all 14 articles in order with unique slugs', () => {
		expect(docs).toHaveLength(14);
		expect(docs[0].slug).toBe('introduction');
		expect(docs.at(-1)?.slug).toBe('privacy-and-security');
		expect(new Set(docs.map((d) => d.slug)).size).toBe(14);
	});

	it('renders headings with ids, a table of contents and callouts', () => {
		const { html, toc } = renderDoc('# Title\n\n## First part\n\ntext\n\n> [!WARNING]\n> Careful.');
		expect(html).not.toContain('<h1');
		expect(html).toContain('<h2 id="first-part">');
		expect(toc).toEqual([{ id: 'first-part', text: 'First part', level: 2 }]);
		expect(html).toContain('callout-warning');
	});

	it('searches titles and content, title matches first', () => {
		expect(searchDocs('pairing')[0].doc.slug).toBe('camera-pairing');
		expect(searchDocs('raw tcp').length).toBeGreaterThan(0);
		expect(searchDocs('zzzz-no-match')).toEqual([]);
	});

	it('links previous and next articles', () => {
		expect(neighbours('introduction').prev).toBeUndefined();
		expect(neighbours('introduction').next?.slug).toBe('getting-started');
		expect(getDoc('faq')?.title).toBe('Frequently Asked Questions');
	});
});
