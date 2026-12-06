import { toast } from 'svelte-sonner';
import type { PhotoRecord } from '#lib/services/storage/photo-db.js';
import { photos } from '#lib/stores/photos.svelte.js';
import { canShareFiles, downloadBlob } from './download.js';

async function filesFor(list: PhotoRecord[]) {
	const out: File[] = [];
	for (const p of list) {
		const blob = await photos.getFile(p.id);
		if (blob) out.push(new File([blob], p.name, { type: p.type, lastModified: p.lastModified }));
	}
	return out;
}

/** Download originals one by one (browsers may ask to allow multiple downloads). */
export async function downloadPhotos(list: PhotoRecord[]) {
	const files = await filesFor(list);
	for (const f of files) {
		downloadBlob(f, f.name);
		await new Promise((r) => setTimeout(r, 250));
	}
	if (files.length < list.length)
		toast.error(`${list.length - files.length} original(s) could not be read.`);
	else
		toast.success(files.length === 1 ? 'Download started.' : `${files.length} downloads started.`);
}

/** Open the system share sheet (on iPhone: “Save Image” puts photos in the Photos app). */
export async function sharePhotos(list: PhotoRecord[]) {
	const files = await filesFor(list);
	if (!canShareFiles(files)) return downloadPhotos(list);
	try {
		await navigator.share({ files });
	} catch (e) {
		if (!(e instanceof DOMException && e.name === 'AbortError')) toast.error('Sharing failed.');
	}
}

export function shareSupported() {
	return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
}
