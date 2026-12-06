import { z } from 'zod';
import { nowIso } from '#lib/utils/time.js';
import { readLocal, removeLocal, writeLocal } from '#lib/utils/local.js';

export type LogLevel = 'info' | 'warn' | 'error';

const entrySchema = z.object({
	id: z.string(),
	at: z.string(),
	level: z.enum(['info', 'warn', 'error']),
	source: z.string(),
	message: z.string()
});
export type LogEntry = z.infer<typeof entrySchema>;

const KEY = 'fujiconnect:logs';
const MAX = 300;

/** Connection and app logs. Stored only in this browser; never transmitted. */
export class Logger {
	entries = $state<LogEntry[]>([]);
	persist = true;

	constructor(private readonly storageKey: string | null = KEY) {
		if (storageKey) this.entries = readLocal(storageKey, z.array(entrySchema), []);
	}

	log(level: LogLevel, source: string, message: string) {
		const entry: LogEntry = {
			id: crypto.randomUUID(),
			at: nowIso(),
			level,
			source,
			message
		};
		this.entries = [entry, ...this.entries].slice(0, MAX);
		this.save();
		return entry;
	}

	info = (source: string, message: string) => this.log('info', source, message);
	warn = (source: string, message: string) => this.log('warn', source, message);
	error = (source: string, message: string) => this.log('error', source, message);

	clear() {
		this.entries = [];
		if (this.storageKey) removeLocal(this.storageKey);
	}

	setPersist(persist: boolean) {
		this.persist = persist;
		if (!persist && this.storageKey) removeLocal(this.storageKey);
		else this.save();
	}

	private save() {
		if (this.persist && this.storageKey) writeLocal(this.storageKey, this.entries);
	}
}

export const logger = new Logger();
