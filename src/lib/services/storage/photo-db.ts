/**
 * IndexedDB storage for photos. Metadata + small thumbnails live in `photos` (cheap to list);
 * original files live in `files` and are read only when viewed or downloaded.
 */

export type PhotoSource = 'local' | 'camera';

export type PhotoExif = {
	make?: string;
	model?: string;
	lens?: string;
	iso?: number;
	exposureTime?: number;
	fNumber?: number;
	focalLength?: number;
	exposureCompensation?: number;
};

export type PhotoRecord = {
	id: string;
	name: string;
	type: string;
	size: number;
	lastModified: number;
	importedAt: string;
	/** Capture time from EXIF, when present. */
	takenAt?: string;
	width?: number;
	height?: number;
	source: PhotoSource;
	thumb?: Blob;
	exif?: PhotoExif;
};

const DB_NAME = 'fujiconnect';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
	dbPromise ??= new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains('photos'))
				db.createObjectStore('photos', { keyPath: 'id' });
			if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => {
			dbPromise = null;
			reject(req.error ?? new Error('Could not open the photo database.'));
		};
	});
	return dbPromise;
}

function done(tx: IDBTransaction) {
	return new Promise<void>((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error ?? new Error('Storage transaction failed.'));
		tx.onabort = () =>
			reject(tx.error ?? new Error('Storage transaction aborted (storage may be full).'));
	});
}

function request<T>(req: IDBRequest<T>) {
	return new Promise<T>((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error('Storage request failed.'));
	});
}

export async function listPhotos(): Promise<PhotoRecord[]> {
	const db = await open();
	return request(
		db.transaction('photos').objectStore('photos').getAll() as IDBRequest<PhotoRecord[]>
	);
}

export async function getPhotoFile(id: string): Promise<Blob | undefined> {
	const db = await open();
	const row = await request(
		db.transaction('files').objectStore('files').get(id) as IDBRequest<
			{ id: string; blob: Blob } | undefined
		>
	);
	return row?.blob;
}

export async function addPhoto(record: PhotoRecord, file: Blob) {
	const db = await open();
	const tx = db.transaction(['photos', 'files'], 'readwrite');
	tx.objectStore('photos').put(record);
	tx.objectStore('files').put({ id: record.id, blob: file });
	await done(tx);
}

export async function deletePhotos(ids: string[]) {
	const db = await open();
	const tx = db.transaction(['photos', 'files'], 'readwrite');
	for (const id of ids) {
		tx.objectStore('photos').delete(id);
		tx.objectStore('files').delete(id);
	}
	await done(tx);
}

export async function clearPhotos() {
	const db = await open();
	const tx = db.transaction(['photos', 'files'], 'readwrite');
	tx.objectStore('photos').clear();
	tx.objectStore('files').clear();
	await done(tx);
}
