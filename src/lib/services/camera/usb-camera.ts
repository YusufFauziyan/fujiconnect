/**
 * A camera on a USB cable, reached through the local bridge (gphoto2). In card-reader / file mode
 * the camera exposes its card only: photos can be listed and downloaded, nothing else.
 */
import type {
	CameraAdapter,
	CameraCapabilities,
	CameraInfo,
	CameraPhoto,
	CameraSettings,
	CameraStatus
} from '#lib/types/camera.js';
import { UnsupportedError } from '#lib/types/camera.js';
import { bridgeFile, bridgePhotos, type BridgePhoto } from './usb-bridge.js';

export const USB_TETHER_REASON =
	'Over USB the camera is in card-reader mode, which only shares the card. Live view, shutter and settings over USB need tethering mode and are not supported yet; use the Bluetooth remote for the shutter.';

export class UsbCamera implements CameraAdapter {
	private byId = new Map<string, BridgePhoto>();

	constructor(private readonly info: { model: string; version?: string }) {}

	async initialize() {}
	async connect() {}
	async disconnect() {}

	getCapabilities(): CameraCapabilities {
		return {
			liveView: false,
			capture: false,
			listPhotos: true,
			downloadPhoto: true,
			settings: false,
			battery: false
		};
	}

	getStatus(): CameraStatus {
		return { connection: 'connected' };
	}

	getCameraInfo(): CameraInfo {
		return {
			model: this.info.model,
			manufacturer: 'Fujifilm',
			firmware: this.info.version,
			simulated: false
		};
	}

	async listPhotos(): Promise<CameraPhoto[]> {
		const list = await bridgePhotos();
		this.byId = new Map(list.map((p) => [p.id, p]));
		return list.map((p) => ({
			id: p.id,
			name: p.name,
			size: p.size,
			capturedAt: new Date(p.mtime * 1000).toISOString()
		}));
	}

	async downloadPhoto(id: string): Promise<Blob> {
		const p = this.byId.get(id);
		if (!p) throw new Error('Unknown photo; refresh the list.');
		return bridgeFile(p);
	}

	async capturePhoto(): Promise<never> {
		throw new UnsupportedError(USB_TETHER_REASON);
	}

	getLiveView() {
		return null;
	}

	getSettings(): CameraSettings {
		throw new UnsupportedError(USB_TETHER_REASON);
	}

	async updateSettings(): Promise<CameraSettings> {
		throw new UnsupportedError(USB_TETHER_REASON);
	}
}
