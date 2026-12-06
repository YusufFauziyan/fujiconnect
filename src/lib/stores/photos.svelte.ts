import { z } from 'zod';
import * as db from '#lib/services/storage/photo-db.js';
import type { PhotoRecord, PhotoSource } from '#lib/services/storage/photo-db.js';
import { buildRecord, fileKey, validateFile } from '#lib/services/storage/photo-import.js';
import { readLocal, writeLocal } from '#lib/utils/local.js';
import { logger } from './logs.svelte.js';

const historySchema = z.array(
	z.object({
		id: z.string(),
		at: z.string(),
		source: z.enum(['local', 'camera']),
		imported: z.number(),
		skipped: z.number(),
		failed: z.number(),
		bytes: z.number()
	})
);
export type TransferEntry = z.infer<typeof historySchema>[number];
const HISTORY_KEY = 'fujiconnect:transfer-history';

export type ImportProgress = { total: number; done: number; current: string };
export type ImportResult = {
	imported: PhotoRecord[];
	skipped: string[];
	failed: { name: string; reason: string }[];
};

class PhotoStore {
	items = $state.raw<PhotoRecord[]>([]);
	loaded = $state(false);
	loadError = $state<string | null>(null);
	progress = $state<ImportProgress | null>(null);
	history = $state<TransferEntry[]>(readLocal(HISTORY_KEY, historySchema, []));

	private urls = new Map<string, string>();
	private loading: Promise<void> | null = null;

	load(force = false) {
		if (this.loading && !force) return this.loading;
		this.loading = (async () => {
			try {
				this.items = await db.listPhotos();
				this.loadError = null;
			} catch (e) {
				this.loadError = e instanceof Error ? e.message : 'Could not read the photo library.';
			} finally {
				this.loaded = true;
			}
		})();
		return this.loading;
	}

	/** Object URL for a photo's thumbnail, created once and reused. */
	thumbUrl(p: PhotoRecord) {
		if (!p.thumb) return undefined;
		let url = this.urls.get(p.id);
		if (!url) {
			url = URL.createObjectURL(p.thumb);
			this.urls.set(p.id, url);
		}
		return url;
	}

	async importFiles(files: File[], source: PhotoSource = 'local'): Promise<ImportResult> {
		await this.load();
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local lookup, not state
		const known = new Set(this.items.map(fileKey));
		const result: ImportResult = { imported: [], skipped: [], failed: [] };
		this.progress = { total: files.length, done: 0, current: '' };
		let bytes = 0;

		for (const file of files) {
			this.progress = { ...this.progress, current: file.name };
			const check = validateFile(file);
			if (!check.ok) result.failed.push({ name: file.name, reason: check.reason });
			else if (known.has(fileKey(file))) result.skipped.push(file.name);
			else {
				try {
					const record = await buildRecord(file, source);
					await db.addPhoto(record, file);
					known.add(fileKey(file));
					result.imported.push(record);
					bytes += file.size;
				} catch (e) {
					result.failed.push({
						name: file.name,
						reason: e instanceof Error ? e.message : 'Could not save the file.'
					});
				}
			}
			this.progress = { ...this.progress, done: this.progress.done + 1 };
		}

		this.items = [...this.items, ...result.imported];
		this.progress = null;
		this.addHistory({
			source,
			imported: result.imported.length,
			skipped: result.skipped.length,
			failed: result.failed.length,
			bytes
		});
		logger.info(
			'transfer',
			`Imported ${result.imported.length} ${source} photo(s); ${result.skipped.length} duplicate(s) skipped, ${result.failed.length} failed.`
		);
		for (const f of result.failed) logger.warn('transfer', `${f.name}: ${f.reason}`);
		return result;
	}

	async remove(ids: string[]) {
		await db.deletePhotos(ids);
		const gone = new Set(ids);
		for (const id of ids) this.revoke(id);
		this.items = this.items.filter((p) => !gone.has(p.id));
		logger.info('library', `Deleted ${ids.length} photo(s) from this device.`);
	}

	async clear() {
		await db.clearPhotos();
		for (const id of this.urls.keys()) this.revoke(id);
		this.items = [];
		logger.info('library', 'Cleared the photo library on this device.');
	}

	clearHistory() {
		this.history = [];
		writeLocal(HISTORY_KEY, []);
	}

	getFile(id: string) {
		return db.getPhotoFile(id);
	}

	private addHistory(e: Omit<TransferEntry, 'id' | 'at'>) {
		this.history = [
			{ id: crypto.randomUUID(), at: new Date().toISOString(), ...e },
			...this.history
		].slice(0, 100);
		writeLocal(HISTORY_KEY, this.history);
	}

	private revoke(id: string) {
		const url = this.urls.get(id);
		if (url) URL.revokeObjectURL(url);
		this.urls.delete(id);
	}
}

export const photos = new PhotoStore();
