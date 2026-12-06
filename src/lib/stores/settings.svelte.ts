import { z } from 'zod';
import { readLocal, writeLocal } from '#lib/utils/local.js';

export const settingsSchema = z.object({
	gallery: z
		.object({
			density: z.enum(['comfortable', 'compact']).default('comfortable'),
			groupBy: z.enum(['day', 'month', 'none']).default('day'),
			sort: z
				.enum(['taken-desc', 'taken-asc', 'imported-desc', 'name-asc', 'size-desc'])
				.default('taken-desc')
		})
		.prefault({}),
	connection: z
		.object({
			timeoutSeconds: z.number().int().min(3).max(60).default(10),
			maxRetries: z.number().int().min(0).max(5).default(2),
			autoReconnect: z.boolean().default(true),
			cameraHost: z.string().default('192.168.0.1')
		})
		.prefault({}),
	privacy: z
		.object({
			/** Keep connection logs in this browser between visits. */
			persistLogs: z.boolean().default(true)
		})
		.prefault({})
});

export type Settings = z.infer<typeof settingsSchema>;

const KEY = 'fujiconnect:settings';

export const defaultSettings: Settings = settingsSchema.parse({});

/** Parse stored settings; unknown or invalid fields fall back to defaults. */
export function parseSettings(value: unknown): Settings {
	const result = settingsSchema.safeParse(value);
	return result.success ? result.data : defaultSettings;
}

class SettingsStore {
	current = $state<Settings>(readLocal(KEY, settingsSchema, defaultSettings));

	update(mutator: (s: Settings) => void) {
		mutator(this.current);
		writeLocal(KEY, $state.snapshot(this.current));
	}

	reset() {
		this.current = structuredClone(defaultSettings);
		writeLocal(KEY, this.current);
	}
}

export const settings = new SettingsStore();
