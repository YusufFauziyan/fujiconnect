/**
 * SIMULATION ONLY. A stand-in camera for development and for exploring the UI.
 * It never talks to hardware, never creates photos, and every value it returns is labeled simulated.
 */
import type {
	CameraAdapter,
	CameraCapabilities,
	CameraInfo,
	CameraPhoto,
	CameraSettings,
	CameraStatus,
	LiveViewSource
} from '#lib/types/camera.js';
import { UnsupportedError } from '#lib/types/camera.js';

const capabilities: CameraCapabilities = {
	liveView: true,
	capture: true,
	listPhotos: true,
	downloadPhoto: false,
	settings: true,
	// Battery is never simulated: it is only shown when a real camera reports it.
	battery: false
};

export class MockCameraAdapter implements CameraAdapter {
	private connected = false;
	private settings: CameraSettings = {
		iso: 400,
		shutterSpeed: '1/250',
		aperture: 5.6,
		exposureCompensation: 0,
		focusMode: 'AF-S',
		focusPoint: { x: 0.5, y: 0.5 },
		captureMode: 'single'
	};

	async initialize() {}

	getCapabilities() {
		return capabilities;
	}

	async connect() {
		this.connected = true;
	}

	async disconnect() {
		this.connected = false;
	}

	getStatus(): CameraStatus {
		return { connection: this.connected ? 'connected' : 'disconnected' };
	}

	getCameraInfo(): CameraInfo {
		return { manufacturer: 'Simulated', model: 'Simulated Camera', simulated: true };
	}

	async capturePhoto() {
		this.assertConnected();
		await new Promise((r) => setTimeout(r, 250));
		return { simulated: true };
	}

	getLiveView(): LiveViewSource | null {
		return this.connected ? simulatedLiveView(() => this.settings) : null;
	}

	async listPhotos(): Promise<CameraPhoto[]> {
		this.assertConnected();
		return [];
	}

	async downloadPhoto(): Promise<Blob> {
		throw new UnsupportedError('The simulated camera has no photos to download.');
	}

	getSettings() {
		return { ...this.settings };
	}

	async updateSettings(patch: Partial<CameraSettings>) {
		this.assertConnected();
		this.settings = { ...this.settings, ...patch };
		return this.getSettings();
	}

	private assertConnected() {
		if (!this.connected) throw new Error('Camera is not connected.');
	}
}

/** A synthetic scene (horizon, sun, drifting light) so the remote layout can be evaluated. */
function simulatedLiveView(getSettings: () => CameraSettings): LiveViewSource {
	return {
		simulated: true,
		draw(ctx, w, h, t) {
			const s = getSettings();
			// Brightness follows exposure compensation so the controls visibly respond.
			const light = Math.max(0.35, Math.min(1.4, 1 + s.exposureCompensation * 0.18));
			const sky = ctx.createLinearGradient(0, 0, 0, h);
			sky.addColorStop(0, shade('#3b5b86', light));
			sky.addColorStop(0.62, shade('#d79a6b', light));
			sky.addColorStop(0.62, shade('#2a3140', light));
			sky.addColorStop(1, shade('#171b22', light));
			ctx.fillStyle = sky;
			ctx.fillRect(0, 0, w, h);

			const sunX = w * (0.3 + 0.05 * Math.sin(t / 4000));
			const sun = ctx.createRadialGradient(sunX, h * 0.55, 0, sunX, h * 0.55, w * 0.25);
			sun.addColorStop(0, `rgba(255, 220, 170, ${0.9 * light})`);
			sun.addColorStop(1, 'rgba(255, 220, 170, 0)');
			ctx.fillStyle = sun;
			ctx.fillRect(0, 0, w, h);

			ctx.fillStyle = shade('#11151b', light);
			ctx.beginPath();
			ctx.moveTo(0, h * 0.66);
			for (let x = 0; x <= w; x += w / 12) {
				ctx.lineTo(x, h * (0.6 + 0.05 * Math.sin(x / 50 + 1)));
			}
			ctx.lineTo(w, h);
			ctx.lineTo(0, h);
			ctx.fill();

			// Manual focus softens the frame slightly so MF reads differently from AF.
			if (s.focusMode === 'MF') {
				ctx.fillStyle = 'rgba(255,255,255,0.04)';
				ctx.fillRect(0, 0, w, h);
			}
		}
	};
}

function shade(hex: string, factor: number) {
	const n = parseInt(hex.slice(1), 16);
	const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
	return `rgb(${c(n >> 16)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
}
