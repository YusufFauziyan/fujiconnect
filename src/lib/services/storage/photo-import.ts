import type { PhotoExif, PhotoRecord, PhotoSource } from './photo-db.js';

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
export const ACCEPTED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];
export const ACCEPT_ATTR = [...ACCEPTED_TYPES, ...ACCEPTED_EXTENSIONS.map((e) => `.${e}`)].join(
	','
);
export const MAX_FILE_BYTES = 150 * 1024 * 1024;

export type FileCheck = { ok: true } | { ok: false; reason: string };

/** Validate an imported file by extension, MIME type and size (the browser decode is checked later). */
export function validateFile(file: { name: string; type: string; size: number }): FileCheck {
	const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
	if (!ACCEPTED_EXTENSIONS.includes(ext)) {
		return {
			ok: false,
			reason: `Unsupported file type ".${ext || '?'}". Use JPEG, PNG, WebP or HEIC.`
		};
	}
	// Some browsers report an empty type (e.g. HEIC on desktop); trust the extension then.
	if (file.type && !ACCEPTED_TYPES.includes(file.type)) {
		return {
			ok: false,
			reason: `The file reports type "${file.type}", which is not an image FujiConnect accepts.`
		};
	}
	if (file.size === 0) return { ok: false, reason: 'The file is empty.' };
	if (file.size > MAX_FILE_BYTES) return { ok: false, reason: 'The file is larger than 150 MB.' };
	return { ok: true };
}

/** Stable identity used to skip importing the same file twice. */
export function fileKey(f: { name: string; size: number; lastModified: number }) {
	return `${f.name}|${f.size}|${f.lastModified}`;
}

const THUMB_MAX = 480;

async function makeThumbnail(
	file: Blob
): Promise<{ thumb?: Blob; width?: number; height?: number }> {
	try {
		const bitmap = await createImageBitmap(file);
		const scale = Math.min(1, THUMB_MAX / Math.max(bitmap.width, bitmap.height));
		const w = Math.round(bitmap.width * scale);
		const h = Math.round(bitmap.height * scale);
		const canvas = document.createElement('canvas');
		canvas.width = w;
		canvas.height = h;
		canvas.getContext('2d')?.drawImage(bitmap, 0, 0, w, h);
		const result = { width: bitmap.width, height: bitmap.height };
		bitmap.close();
		const thumb = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.8));
		return { ...result, thumb: thumb ?? undefined };
	} catch {
		// The browser cannot decode this format (e.g. HEIC outside Safari): keep the file, no preview.
		return {};
	}
}

type ExifTags = {
	Make?: string;
	Model?: string;
	LensModel?: string;
	ISO?: number;
	ExposureTime?: number;
	FNumber?: number;
	FocalLength?: number;
	ExposureCompensation?: number;
	DateTimeOriginal?: Date;
};

export async function readExif(file: Blob): Promise<{ exif?: PhotoExif; takenAt?: string }> {
	try {
		const exifr = (await import('exifr')).default;
		const t = (await exifr.parse(file, {
			pick: [
				'Make',
				'Model',
				'LensModel',
				'ISO',
				'ExposureTime',
				'FNumber',
				'FocalLength',
				'ExposureCompensation',
				'DateTimeOriginal'
			]
		})) as ExifTags | undefined;
		if (!t) return {};
		return {
			exif: {
				make: t.Make?.trim(),
				model: t.Model?.trim(),
				lens: t.LensModel?.trim(),
				iso: t.ISO,
				exposureTime: t.ExposureTime,
				fNumber: t.FNumber,
				focalLength: t.FocalLength,
				exposureCompensation: t.ExposureCompensation
			},
			takenAt:
				t.DateTimeOriginal instanceof Date && !isNaN(+t.DateTimeOriginal)
					? t.DateTimeOriginal.toISOString()
					: undefined
		};
	} catch {
		return {};
	}
}

export async function buildRecord(file: File, source: PhotoSource): Promise<PhotoRecord> {
	const [thumbInfo, exifInfo] = await Promise.all([makeThumbnail(file), readExif(file)]);
	return {
		id: crypto.randomUUID(),
		name: file.name,
		type: file.type || `image/${file.name.split('.').pop()?.toLowerCase()}`,
		size: file.size,
		lastModified: file.lastModified,
		importedAt: new Date().toISOString(),
		source,
		...thumbInfo,
		...exifInfo
	};
}
