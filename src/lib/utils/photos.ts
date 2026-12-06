import type { PhotoRecord, PhotoSource } from '#lib/services/storage/photo-db.js';

export type SortKey = 'taken-desc' | 'taken-asc' | 'imported-desc' | 'name-asc' | 'size-desc';
export type GroupBy = 'day' | 'month' | 'none';

/** Capture time when known, otherwise the file's modified time. */
export const photoDate = (p: PhotoRecord) => p.takenAt ?? new Date(p.lastModified).toISOString();

export function filterPhotos(photos: PhotoRecord[], query: string, source: PhotoSource | 'all') {
	const q = query.trim().toLowerCase();
	return photos.filter((p) => {
		if (source !== 'all' && p.source !== source) return false;
		if (!q) return true;
		return [p.name, p.exif?.model, p.exif?.make, p.exif?.lens].some((v) =>
			v?.toLowerCase().includes(q)
		);
	});
}

export function sortPhotos(photos: PhotoRecord[], key: SortKey) {
	const list = [...photos];
	const by: Record<SortKey, (a: PhotoRecord, b: PhotoRecord) => number> = {
		'taken-desc': (a, b) => photoDate(b).localeCompare(photoDate(a)),
		'taken-asc': (a, b) => photoDate(a).localeCompare(photoDate(b)),
		'imported-desc': (a, b) => b.importedAt.localeCompare(a.importedAt),
		'name-asc': (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
		'size-desc': (a, b) => b.size - a.size
	};
	return list.sort(by[key]);
}

export type PhotoGroup<T = PhotoRecord> = { key: string; label: string; photos: T[] };

/** Group consecutive photos by local day or month of their date (input order is kept). */
export function groupPhotos<T = PhotoRecord>(
	photos: T[],
	by: GroupBy,
	dateOf: (p: T) => string = photoDate as unknown as (p: T) => string
): PhotoGroup<T>[] {
	if (by === 'none') return photos.length ? [{ key: 'all', label: '', photos }] : [];
	const groups: PhotoGroup<T>[] = [];
	for (const p of photos) {
		const d = new Date(dateOf(p));
		const key =
			by === 'day'
				? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
				: `${d.getFullYear()}-${d.getMonth()}`;
		const last = groups.at(-1);
		if (last?.key === key) last.photos.push(p);
		else
			groups.push({
				key,
				label: d.toLocaleDateString(
					'en-US',
					by === 'day'
						? { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }
						: { month: 'long', year: 'numeric' }
				),
				photos: [p]
			});
	}
	return groups;
}

export function formatBytes(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	const units = ['KB', 'MB', 'GB', 'TB'];
	let v = bytes / 1024;
	let i = 0;
	while (v >= 1024 && i < units.length - 1) {
		v /= 1024;
		i++;
	}
	return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

export function formatExposure(seconds?: number) {
	if (!seconds) return undefined;
	return seconds >= 1 ? `${seconds}s` : `1/${Math.round(1 / seconds)}s`;
}

export function formatDateTime(iso: string) {
	return new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

export function timeAgo(iso: string, now = Date.now()) {
	const s = Math.round((now - new Date(iso).getTime()) / 1000);
	if (s < 45) return 'just now';
	const m = Math.round(s / 60);
	if (m < 60) return `${m} min ago`;
	const h = Math.round(m / 60);
	if (h < 24) return `${h} h ago`;
	const d = Math.round(h / 24);
	return d < 30 ? `${d} d ago` : new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium' });
}
