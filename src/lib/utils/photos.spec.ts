import { describe, expect, it } from 'vitest';
import type { PhotoRecord } from '#lib/services/storage/photo-db.js';
import { validateFile } from '#lib/services/storage/photo-import.js';
import { filterPhotos, formatBytes, formatExposure, groupPhotos, sortPhotos } from './photos.js';

const p = (id: string, takenAt: string, extra: Partial<PhotoRecord> = {}): PhotoRecord => ({
	id,
	name: `${id}.jpg`,
	type: 'image/jpeg',
	size: 1000,
	lastModified: 0,
	importedAt: '2026-01-01T00:00:00.000Z',
	takenAt,
	source: 'local',
	...extra
});

describe('photo helpers', () => {
	const photos = [
		p('DSCF0002', '2026-03-02T10:00:00'),
		p('DSCF0010', '2026-03-02T09:00:00', { exif: { model: 'X-T5' } }),
		p('DSCF0001', '2026-02-10T09:00:00', { source: 'camera', size: 5000 })
	];

	it('sorts by date, name (numeric) and size', () => {
		expect(sortPhotos(photos, 'taken-asc').map((x) => x.id)).toEqual([
			'DSCF0001',
			'DSCF0010',
			'DSCF0002'
		]);
		expect(sortPhotos(photos, 'name-asc').map((x) => x.id)).toEqual([
			'DSCF0001',
			'DSCF0002',
			'DSCF0010'
		]);
		expect(sortPhotos(photos, 'size-desc')[0].id).toBe('DSCF0001');
	});

	it('filters by text (name or camera model) and source', () => {
		expect(filterPhotos(photos, 'x-t5', 'all').map((x) => x.id)).toEqual(['DSCF0010']);
		expect(filterPhotos(photos, '', 'camera').map((x) => x.id)).toEqual(['DSCF0001']);
	});

	it('groups by day and month', () => {
		const sorted = sortPhotos(photos, 'taken-desc');
		expect(groupPhotos(sorted, 'day').map((g) => g.photos.length)).toEqual([2, 1]);
		expect(groupPhotos(sorted, 'month').map((g) => g.photos.length)).toEqual([2, 1]);
		expect(groupPhotos([], 'none')).toEqual([]);
	});

	it('formats sizes and exposure times', () => {
		expect(formatBytes(512)).toBe('512 B');
		expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
		expect(formatExposure(1 / 250)).toBe('1/250s');
		expect(formatExposure(2)).toBe('2s');
	});
});

describe('validateFile', () => {
	it('accepts images and rejects everything else', () => {
		expect(validateFile({ name: 'a.JPG', type: 'image/jpeg', size: 10 }).ok).toBe(true);
		expect(validateFile({ name: 'a.heic', type: '', size: 10 }).ok).toBe(true);
		expect(validateFile({ name: 'a.exe', type: 'application/x-msdownload', size: 10 }).ok).toBe(
			false
		);
		expect(validateFile({ name: 'a.jpg', type: 'text/html', size: 10 }).ok).toBe(false);
		expect(validateFile({ name: 'a.jpg', type: 'image/jpeg', size: 0 }).ok).toBe(false);
		expect(validateFile({ name: 'a.jpg', type: 'image/jpeg', size: 200 * 1024 * 1024 }).ok).toBe(
			false
		);
	});
});
