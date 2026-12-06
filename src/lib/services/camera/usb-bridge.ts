/**
 * Client for the local USB bridge (bridge/usb-bridge.ts, started with `pnpm bridge`).
 * The bridge only listens on 127.0.0.1; photos go camera → this computer → IndexedDB.
 */
import type { BridgePhoto } from '../../../../bridge/gphoto-list.ts';

export type { BridgePhoto };
export const BRIDGE_URL = 'http://127.0.0.1:5180';

export type BridgeStatus = {
	connected: boolean;
	/** Which link the bridge is using: the USB cable or a Wi-Fi photo session. */
	transport?: 'usb' | 'wifi';
	camera: { model: string; version?: string; serial?: string } | null;
};

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
	const res = await fetch(BRIDGE_URL + path, { signal });
	if (!res.ok) {
		const body = (await res.json().catch(() => null)) as { error?: string } | null;
		throw new Error(body?.error ?? `USB bridge error ${res.status}`);
	}
	return (await res.json()) as T;
}

/** null when the bridge is not running (fetch cannot reach it). */
export async function bridgeStatus(): Promise<BridgeStatus | null> {
	try {
		return await get<BridgeStatus>('/status', AbortSignal.timeout(30_000));
	} catch (e) {
		if (e instanceof TypeError || (e instanceof DOMException && e.name === 'TimeoutError'))
			return null;
		throw e;
	}
}

/** Newest first. */
export async function bridgePhotos(): Promise<BridgePhoto[]> {
	const { photos } = await get<{ photos: BridgePhoto[] }>('/photos');
	return photos.sort((a, b) => b.mtime - a.mtime);
}

export const bridgeThumbUrl = (id: string, retry = 0) =>
	`${BRIDGE_URL}/thumb?id=${encodeURIComponent(id)}${retry ? `&r=${retry}` : ''}`;

export type BridgeQuality = 'original' | 'compressed';

/** The original file, or a compressed JPEG of about 2–4 MB (EXIF kept). */
export async function bridgeFile(
	p: BridgePhoto,
	quality: BridgeQuality = 'original'
): Promise<File> {
	const route = quality === 'original' ? 'file' : 'compressed';
	const res = await fetch(`${BRIDGE_URL}/${route}?id=${encodeURIComponent(p.id)}`);
	if (!res.ok) {
		const body = (await res.json().catch(() => null)) as { error?: string } | null;
		throw new Error(body?.error ?? `Could not download ${p.name}`);
	}
	const type = quality === 'original' ? p.mime : 'image/jpeg';
	return new File([await res.blob()], p.name, { type, lastModified: p.mtime * 1000 });
}

/** Screen-sized JPEG for viewing (the original is only downloaded on import / download). */
export const bridgePreviewUrl = (id: string) =>
	`${BRIDGE_URL}/preview?id=${encodeURIComponent(id)}`;

async function post<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
	const res = await fetch(BRIDGE_URL + path, {
		method: 'POST',
		headers: body ? { 'Content-Type': 'application/json' } : undefined,
		body: body ? JSON.stringify(body) : undefined,
		signal
	});
	if (!res.ok) {
		const err = (await res.json().catch(() => null)) as { error?: string } | null;
		throw new Error(err?.error ?? `Bridge error ${res.status}`);
	}
	return (await res.json()) as T;
}

export async function wifiBridgeJoin(ssid: string, password: string): Promise<void> {
	// The bridge joins, then waits up to 20 s for the camera to answer.
	await post('/wifi/join', { ssid, password }, AbortSignal.timeout(60_000));
}

/**
 * `name` must be the name this app registered with the camera over Bluetooth: libfuji uses one
 * client name for both (pak_rt_get_client_name), and the camera waits for that device.
 */
export async function wifiBridgeConnect(
	opts: { host?: string; name?: string } = {},
	signal?: AbortSignal
): Promise<{ connected: boolean; camera: { model: string; version?: string; serial?: string } }> {
	return post('/wifi/connect', opts, signal);
}

export async function wifiBridgeDisconnect(): Promise<void> {
	await post('/wifi/disconnect').catch(() => {});
}

/** Ends the session, forgets the camera network and lets macOS rejoin the usual Wi-Fi. */
export async function wifiBridgeLeave(): Promise<void> {
	await post('/wifi/leave').catch(() => {});
}

/** The untouched original, for full-resolution zoom in the viewer. */
export const bridgeOriginalUrl = (id: string) => `${BRIDGE_URL}/file?id=${encodeURIComponent(id)}`;

// ---------- Wi-Fi remote shooting (bridge/fuji-ptpip.ts; libfuji + fuji-cam-wifi-tool) ----------

export type RemoteExposure = {
	remote?: boolean;
	iso?: { value: number; auto: boolean };
	shutterSpeed?: string;
	aperture?: number;
	exposureCompensation?: number;
};
export type ExposureStep = 'shutterSpeed' | 'aperture' | 'exposureCompensation';

/** Live view as an MJPEG stream; set it as an <img> src while remote mode is on. */
export const wifiLiveViewUrl = (n = 0) => `${BRIDGE_URL}/wifi/liveview?n=${n}`;

export const wifiRemote = (on: boolean) =>
	post<{ remote: boolean }>('/wifi/remote', { on }, AbortSignal.timeout(60_000));
export const wifiExposure = () =>
	get<RemoteExposure>('/wifi/exposure', AbortSignal.timeout(10_000));
export const wifiCapture = () => post('/wifi/capture', {}, AbortSignal.timeout(40_000));
export const wifiStep = (what: ExposureStep, up: boolean) =>
	post<RemoteExposure>('/wifi/step', { what, up }, AbortSignal.timeout(15_000));
export const wifiSetIso = (value: number) =>
	post<RemoteExposure>('/wifi/iso', { value }, AbortSignal.timeout(15_000));
