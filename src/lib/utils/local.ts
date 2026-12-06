import type { z } from 'zod';

/** Read and validate a JSON value from localStorage. Invalid or missing data yields `fallback`. */
export function readLocal<T>(key: string, schema: z.ZodType<T>, fallback: T): T {
	if (typeof localStorage === 'undefined') return fallback;
	try {
		const raw = localStorage.getItem(key);
		if (raw === null) return fallback;
		const parsed = schema.safeParse(JSON.parse(raw));
		return parsed.success ? parsed.data : fallback;
	} catch {
		return fallback;
	}
}

export function writeLocal(key: string, value: unknown) {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Storage full or disabled (e.g. some private modes): the app keeps working in memory.
	}
}

export function removeLocal(key: string) {
	if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
}
