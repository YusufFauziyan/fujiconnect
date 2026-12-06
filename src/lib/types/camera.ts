/**
 * Camera integration contracts. The UI depends only on these types, never on a concrete adapter,
 * so a verified protocol implementation (native bridge, local companion, …) can be added later
 * without touching pages.
 */

export type ConnectionStatus =
	'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

/** How a connection reaches the camera. `simulation` is never a real camera. */
export type ConnectionMethod = 'usb' | 'wifi-direct' | 'wifi-network' | 'bluetooth' | 'simulation';

export type SupportResult = { supported: true } | { supported: false; reason: string };

export type ConnectionCapabilities = {
	method: ConnectionMethod;
	/** Whether the adapter can reach a real camera (false for simulation). */
	realCamera: boolean;
	canDiscover: boolean;
};

export type DiscoveredDevice = { id: string; name: string };

export type ConnectOptions = {
	/** Camera IP address for Wi-Fi methods (no credentials are ever collected). */
	host?: string;
	deviceId?: string;
	signal?: AbortSignal;
	/** Simulation only: make the attempt fail, to exercise retry and error handling. */
	simulateFailure?: boolean;
};

export interface ConnectionAdapter {
	readonly id: ConnectionMethod;
	readonly label: string;
	isSupported(): Promise<SupportResult>;
	getConnectionCapabilities(): ConnectionCapabilities;
	discover(): Promise<DiscoveredDevice[]>;
	connect(options: ConnectOptions): Promise<CameraAdapter>;
	disconnect(): Promise<void>;
	getConnectionStatus(): ConnectionStatus;
	/** Lower bound for the per-attempt timeout (e.g. Bluetooth pairing waits for the user). */
	readonly minTimeoutMs?: number;
	/** Called by the adapter when the link drops without a disconnect() call. */
	onConnectionLost?: (reason: string) => void;
}

export type CameraCapabilities = {
	liveView: boolean;
	capture: boolean;
	listPhotos: boolean;
	downloadPhoto: boolean;
	settings: boolean;
	battery: boolean;
};

export type CameraInfo = {
	model: string;
	manufacturer: string;
	firmware?: string;
	/** True when every value comes from the simulation adapter, never from a camera. */
	simulated: boolean;
};

export type FocusMode = 'AF-S' | 'AF-C' | 'MF';

export type CameraSettings = {
	iso: number | 'AUTO';
	shutterSpeed: string;
	aperture: number;
	exposureCompensation: number;
	focusMode: FocusMode;
	/** Focus point in live-view coordinates, 0..1. */
	focusPoint: { x: number; y: number };
	captureMode: 'single' | 'continuous' | 'timer';
};

export type CameraPhoto = {
	id: string;
	name: string;
	size: number;
	capturedAt?: string;
};

export type CameraStatus = {
	connection: ConnectionStatus;
	/** Percent, only when reported by a real camera. */
	battery?: number;
};

export interface CameraAdapter {
	initialize(): Promise<void>;
	getCapabilities(): CameraCapabilities;
	connect(): Promise<void>;
	disconnect(): Promise<void>;
	getStatus(): CameraStatus;
	getCameraInfo(): CameraInfo;
	capturePhoto(): Promise<{ simulated: boolean; photo?: CameraPhoto }>;
	/** Returns a frame source to draw, or null when live view is unavailable. */
	getLiveView(): LiveViewSource | null;
	listPhotos(): Promise<CameraPhoto[]>;
	downloadPhoto(id: string): Promise<Blob>;
	getSettings(): CameraSettings;
	updateSettings(patch: Partial<CameraSettings>): Promise<CameraSettings>;
}

export interface LiveViewSource {
	/** Draw the current frame into the canvas. */
	draw(ctx: CanvasRenderingContext2D, width: number, height: number, time: number): void;
	simulated: boolean;
}

export class UnsupportedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'UnsupportedError';
	}
}

export class TimeoutError extends Error {
	constructor(message = 'The connection attempt timed out.') {
		super(message);
		this.name = 'TimeoutError';
	}
}

export const METHOD_LABEL: Record<ConnectionMethod, string> = {
	usb: 'USB cable',
	'wifi-direct': 'Wi-Fi Direct',
	'wifi-network': 'Existing Wi-Fi network',
	bluetooth: 'Bluetooth',
	simulation: 'Simulation Mode'
};
