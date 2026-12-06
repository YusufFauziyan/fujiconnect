import { error } from '@sveltejs/kit';
import { docs, getDoc, neighbours, renderDoc } from '#lib/docs/index.js';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () => docs.map((d) => ({ slug: d.slug }));

export const load: PageLoad = ({ params }) => {
	const doc = getDoc(params.slug);
	if (!doc) error(404, 'This article does not exist.');
	return { doc, ...renderDoc(doc.markdown), ...neighbours(doc.slug) };
};
