import { Marked } from 'marked';

export type DocSection = 'Basics' | 'Connecting' | 'Using FujiConnect' | 'Help' | 'Developers';
export type TocItem = { id: string; text: string; level: 2 | 3 };
export type Doc = { slug: string; title: string; section: DocSection; markdown: string };

const files = import.meta.glob<string>('./articles/*.md', {
	query: '?raw',
	import: 'default',
	eager: true
});

const sections: Record<string, DocSection> = {
	introduction: 'Basics',
	'getting-started': 'Basics',
	'supported-devices': 'Basics',
	'camera-setup': 'Connecting',
	'camera-pairing': 'Connecting',
	'wifi-connection': 'Connecting',
	'photo-transfer': 'Using FujiConnect',
	'remote-camera': 'Using FujiConnect',
	'iphone-safari-compatibility': 'Using FujiConnect',
	troubleshooting: 'Help',
	faq: 'Help',
	'technical-architecture': 'Developers',
	'api-reference': 'Developers',
	'privacy-and-security': 'Developers'
};

/** Articles in reading order (file names are prefixed with their position). */
export const docs: Doc[] = Object.entries(files)
	.sort(([a], [b]) => a.localeCompare(b))
	.map(([path, markdown]) => {
		const slug = path.replace(/^.*\/\d+-/, '').replace(/\.md$/, '');
		const title = markdown.match(/^# (.+)$/m)?.[1] ?? slug;
		return { slug, title, section: sections[slug] ?? 'Basics', markdown };
	});

export const docSections = [...new Set(docs.map((d) => d.section))];

export const getDoc = (slug: string) => docs.find((d) => d.slug === slug);

export function neighbours(slug: string) {
	const i = docs.findIndex((d) => d.slug === slug);
	return { prev: i > 0 ? docs[i - 1] : undefined, next: i >= 0 ? docs[i + 1] : undefined };
}

export const slugify = (s: string) =>
	s
		.toLowerCase()
		.replace(/<[^>]+>/g, '')
		.replace(/[^\w\s-]/g, '')
		.trim()
		.replace(/\s+/g, '-');

/**
 * Render an article (trusted, bundled content) to HTML. The leading H1 is dropped (the page shows
 * the title), headings get anchor ids for the table of contents, and `> [!NOTE]` / `> [!WARNING]`
 * blockquotes become styled callouts.
 */
export function renderDoc(markdown: string): { html: string; toc: TocItem[] } {
	const toc: TocItem[] = [];
	const marked = new Marked({
		renderer: {
			heading({ tokens, depth }) {
				const text = this.parser.parseInline(tokens);
				if (depth === 1) return '';
				const id = slugify(text);
				if (depth === 2 || depth === 3)
					toc.push({ id, text: text.replace(/<[^>]+>/g, ''), level: depth });
				return `<h${depth} id="${id}">${text}</h${depth}>`;
			}
		}
	});
	let html = marked.parse(markdown, { async: false });
	html = html.replace(
		/<blockquote>\s*<p>\[!(NOTE|WARNING)\]\s*/g,
		(_, kind: string) =>
			`<blockquote class="callout callout-${kind.toLowerCase()}"><p><span class="callout-label">${kind === 'NOTE' ? 'Note' : 'Warning'}</span>`
	);
	return { html, toc };
}

/** Plain text of an article, for search. */
export const plainText = (markdown: string) =>
	markdown
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/[#>*_`|[\]()-]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const indexed = docs.map((d) => ({ doc: d, text: plainText(d.markdown) }));

export type SearchHit = { doc: Doc; snippet: string };

/** Case-insensitive search over titles and body; every word must match. Title matches rank first. */
export function searchDocs(query: string, limit = 8): SearchHit[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return [];
	return indexed
		.filter(({ doc, text }) => words.every((w) => `${doc.title} ${text}`.toLowerCase().includes(w)))
		.map(({ doc, text }) => {
			const at = text.toLowerCase().indexOf(words[0]);
			const start = Math.max(0, at - 50);
			const snippet = (start > 0 ? '…' : '') + text.slice(start, start + 140) + '…';
			const score = words.filter((w) => doc.title.toLowerCase().includes(w)).length;
			return { doc, snippet, score };
		})
		.sort((a, b) => b.score - a.score)
		.slice(0, limit)
		.map(({ doc, snippet }) => ({ doc, snippet }));
}
