import { getBluetooth } from '#lib/services/connection/adapters.js';

export type BrowserInfo = { browser: string; version: string; os: string; iosWebKit: boolean };

/**
 * Best-effort user-agent parsing for diagnostics. Order matters: Edge and Chrome on iOS also
 * contain "Safari", and every iOS browser is WebKit underneath.
 */
export function parseUserAgent(ua: string): BrowserInfo {
	const pick = (re: RegExp) => ua.match(re)?.[1] ?? '';
	const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && /Mobile\//.test(ua));

	let os = 'Unknown';
	if (ios) os = `iOS ${pick(/OS (\d+[_.]\d+)/).replace('_', '.')}`.trim();
	else if (/Android/.test(ua)) os = `Android ${pick(/Android (\d+(?:\.\d+)?)/)}`.trim();
	else if (/Windows NT/.test(ua)) os = 'Windows';
	else if (/Mac OS X/.test(ua)) os = 'macOS';
	else if (/CrOS/.test(ua)) os = 'ChromeOS';
	else if (/Linux/.test(ua)) os = 'Linux';

	let browser = 'Unknown';
	let version = '';
	if (/EdgiOS\/|Edg\//.test(ua)) [browser, version] = ['Edge', pick(/(?:EdgiOS|Edg)\/([\d.]+)/)];
	else if (/CriOS\//.test(ua)) [browser, version] = ['Chrome', pick(/CriOS\/([\d.]+)/)];
	else if (/FxiOS\/|Firefox\//.test(ua))
		[browser, version] = ['Firefox', pick(/(?:FxiOS|Firefox)\/([\d.]+)/)];
	else if (/SamsungBrowser\//.test(ua))
		[browser, version] = ['Samsung Internet', pick(/SamsungBrowser\/([\d.]+)/)];
	else if (/Chrome\//.test(ua)) [browser, version] = ['Chrome', pick(/Chrome\/([\d.]+)/)];
	else if (/Safari\//.test(ua)) [browser, version] = ['Safari', pick(/Version\/([\d.]+)/)];

	return { browser, version, os, iosWebKit: ios };
}

export type Environment = BrowserInfo & {
	userAgent: string;
	secureContext: boolean;
	online: boolean;
	standalone: boolean;
	webBluetoothSupported: boolean;
	webBluetoothAvailable: boolean | null;
	network: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean } | null;
	storage: { usage?: number; quota?: number; persisted?: boolean } | null;
	indexedDb: boolean;
	serviceWorker: boolean;
	webShareFiles: boolean;
};

type NetworkInformationLike = {
	effectiveType?: string;
	downlink?: number;
	rtt?: number;
	saveData?: boolean;
};

export async function collectEnvironment(): Promise<Environment> {
	const ua = navigator.userAgent;
	const bt = getBluetooth();
	let webBluetoothAvailable: boolean | null = null;
	if (bt?.getAvailability) {
		try {
			webBluetoothAvailable = await bt.getAvailability();
		} catch {
			webBluetoothAvailable = false;
		}
	}
	const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;

	let storage: Environment['storage'] = null;
	if (navigator.storage?.estimate) {
		const est = await navigator.storage.estimate();
		storage = {
			usage: est.usage,
			quota: est.quota,
			persisted: navigator.storage.persisted ? await navigator.storage.persisted() : undefined
		};
	}

	let webShareFiles: boolean;
	try {
		webShareFiles =
			typeof navigator.canShare === 'function' &&
			navigator.canShare({ files: [new File([''], 'probe.jpg', { type: 'image/jpeg' })] });
	} catch {
		webShareFiles = false;
	}

	return {
		...parseUserAgent(ua),
		userAgent: ua,
		secureContext: isSecureContext,
		online: navigator.onLine,
		standalone:
			matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true,
		webBluetoothSupported: !!bt,
		webBluetoothAvailable,
		network: conn
			? {
					effectiveType: conn.effectiveType,
					downlink: conn.downlink,
					rtt: conn.rtt,
					saveData: conn.saveData
				}
			: null,
		storage,
		indexedDb: typeof indexedDB !== 'undefined',
		serviceWorker: 'serviceWorker' in navigator,
		webShareFiles
	};
}
