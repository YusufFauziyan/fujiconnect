/**
 * Fujifilm Bluetooth LE remote: pairing, identification and shutter release over Web Bluetooth.
 *
 * Ported from furble by Guo-Rong Koh (MIT licence), https://github.com/gkoh/furble, branch master:
 * lib/furble/Fujifilm.{h,cpp}, FujifilmBasic.{h,cpp}, FujifilmSecure.{h,cpp}.
 * Every UUID, byte sequence and step order below comes from those files. Nothing is invented.
 *
 * Two variants exist:
 * - "Secure" (firmware from about July 2025): OS-level bonding, then a status read/ack.
 * - "Basic" (older firmware): writes a 4-byte token that the camera advertises in pairing mode.
 *
 * Bluetooth only gives shutter/focus release (and geotag, not implemented here). Live view,
 * settings and photo transfer go over Wi-Fi, which browsers cannot reach.
 *
 * Starting the camera's Wi-Fi access point over Bluetooth (what XApp does when you open photos) is
 * ported from libfuji by Daniel C (MIT licence, itself derived from furble),
 * https://github.com/petabyt/libfuji, lib/bluetooth.c: fuji_bluetooth_connect_to_wifi() and
 * fill_props(); camera address from lib/fujiptp.h. Field reports: libfuji issue #6.
 * The function codes for that request come from Fuji Bridge by Thomas Marchand (MIT licence),
 * https://github.com/Th0rgal/fuji-bridge docs/DEVELOPMENT.md "Bluetooth: waking the camera's Wi-Fi":
 * 3 = InCameraViewing (what XApp sends to browse/import), 4 = RemoteShooting (libfuji's value,
 * which "ignores an import client's init").
 */
import type {
	CameraAdapter,
	CameraCapabilities,
	CameraInfo,
	CameraSettings,
	CameraStatus
} from '#lib/types/camera.js';
import { UnsupportedError } from '#lib/types/camera.js';

/** Fujifilm's Bluetooth company identifier in advertising data (Fujifilm.h COMPANY_ID). */
export const FUJIFILM_COMPANY_ID = 0x04d8;

// Fujifilm.h (shared by both variants)
const SVC_PAIR = '91f1de68-dff6-466e-8b65-ff13b0f16fb8';
const CHR_PAIR = 'aba356eb-9633-4e60-b73f-f52516dbd671';
const CHR_IDEN = '85b9163e-62d1-49ff-a6f5-054b4630d4a1';
const SVC_CONF = '4c0020fe-f3b6-40de-acc9-77d129067b14';
const CHR_IND1 = 'a68e3f66-0fcc-4395-8d4c-aa980b5877fa';
const CHR_IND2 = 'bd17ba04-b76b-4892-a545-b73ba1f74dae';
const CHR_NOT1 = 'f9150137-5d40-4801-a8dc-f7fc5b01da50';
const CHR_IND3 = '049ec406-ef75-4205-a390-08fe209c51f0';
const GEOTAG_UPDATE = 'ad06c7b7-f41a-46f4-a29a-712055319122';
const SVC_SHUTTER = '6514eb81-4e8f-458d-aa2a-e691336cdfac';
const CHR_SHUTTER = '7fcf49c6-4ff0-4777-a03d-1a79166af7a8';

// libfuji lib/bluetooth.c: Wi-Fi start and access point credentials.
/** CHR_WIFI_TRIGGER (FUNCTION_LAUNCH_REQUEST, in SVC_SHUTTER): u16 function code. */
const CHR_WIFI_TRIGGER = '600655e6-3637-42f1-8fb2-44efc5c63b13';
const WIFI_FUNCTION = { browse: 0x03, remote: 0x04 } as const;
export type WifiPurpose = keyof typeof WIFI_FUNCTION;
/** CHR_UNKNOWN1_SSID / CHR_UNKNOWN1_PASSWORD (in NOTX_SVC): plain strings. */
const CHR_WIFI_SSID = 'bf6dc9cf-3606-4ec9-a4c8-d77576e93ea4';
const CHR_WIFI_PASSWORD = 'e809256a-915c-4967-92e8-53b7d4cad213';
/** lib/fujiptp.h FUJI_PTP_IP / FUJI_CMD_IP_PORT. */
export const FUJI_WIFI_ADDRESS = { ip: '192.168.0.1', port: 55740 } as const;

// FujifilmSecure.h
const SEC_PAIR_SVC = '123d8f06-62a1-4935-9322-833c531ee225';
const SEC_STATUS_CHR = 'f557d96b-8284-4667-8793-b971c1deca2a';
const NOTX_SVC = '4e941240-d01d-46b9-a5ea-67636806830b';
const NOT4_CHR = 'bf6dc9cf-3606-4ec9-a4c8-d77576e93ea4';
const NOT5_CHR = '75823784-fbb7-4b71-abae-cd9a34072e3c';
const NOT6_CHR = 'e6692c5c-b7cd-44f4-95fc-eda07ce32560';
const NOT7_CHR = 'aab609c4-94dd-4d89-bc60-665d5090b828';
const NOT8_CHR = '2a125640-706d-4dd1-b420-c0f4ab93c361';
const NOT9_CHR = '82a9f452-c5ce-4ef5-8203-3fc9a47f8171';
const NOT10_CHR = 'deef7187-3f43-4364-9e22-11a8c8a15951';
const GEOTAG_SYNC_INTERVAL_CHR = 'c95d91ae-b247-4d6d-8661-7dd5d6a0f85b';
/** GEOTAG_SYNC_INTERVAL = 10 (uint16, little-endian). */
const GEOTAG_SYNC_INTERVAL = new Uint8Array([0x0a, 0x00]);

// Fujifilm.h shutter commands: each action writes SHUTTER_CMD, then the parameter.
const SHUTTER_CMD = new Uint8Array([0x01, 0x00]);
const SHUTTER_RELEASE = new Uint8Array([0x00, 0x00]);
const SHUTTER_PRESS = new Uint8Array([0x02, 0x00]);
const SHUTTER_FOCUS = new Uint8Array([0x03, 0x00]);

/** Every service the page touches; Web Bluetooth only exposes services listed up front. */
export const FUJIFILM_OPTIONAL_SERVICES = [SVC_PAIR, SVC_CONF, SVC_SHUTTER, SEC_PAIR_SVC, NOTX_SVC];

/** Bytes backed by a plain ArrayBuffer, as Web Bluetooth writes require. */
export type Bytes = Uint8Array<ArrayBuffer>;

export type BleLog = (level: 'info' | 'warn' | 'error', message: string) => void;

export const hex = (v: DataView | Uint8Array) => {
	const bytes = v instanceof Uint8Array ? v : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
	return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');
};

/**
 * Basic pairing token from advertising data: furble's adv_basic_t is company id, type 0x02, then
 * 4 token bytes. Web Bluetooth strips the company id, so the value is [0x02, t0, t1, t2, t3].
 */
export function tokenFromManufacturerData(data: DataView | undefined): Bytes | null {
	if (!data || data.byteLength !== 5 || data.getUint8(0) !== 0x02) return null;
	return Uint8Array.from({ length: 4 }, (_, i) => data.getUint8(i + 1));
}

type Sub = { svc: BluetoothRemoteGATTService; uuid: string; required: boolean };

/** Connected camera that supports shutter and focus release only. */
export class FujifilmBleCamera implements CameraAdapter {
	private busy: Promise<unknown> = Promise.resolve();

	constructor(
		private readonly device: BluetoothDevice,
		private readonly server: BluetoothRemoteGATTServer,
		private readonly shutter: BluetoothRemoteGATTCharacteristic,
		readonly variant: 'secure' | 'basic'
	) {}

	/**
	 * Asks the camera to start its Wi-Fi access point and returns its name and password
	 * (libfuji fuji_bluetooth_connect_to_wifi + fill_props). The camera's IP is FUJI_WIFI_ADDRESS.
	 * The password is the camera's own access-point key; the caller must not store it.
	 */
	startWifi(
		log: BleLog,
		purpose: WifiPurpose = 'browse',
		timeoutMs = 20_000
	): Promise<{ ssid: string; password: string }> {
		const run = this.busy.then(async () => {
			// "xapp does this, probably to depress shutter in case it got stuck"
			await this.writeShutter(SHUTTER_RELEASE);
			await new Promise((r) => setTimeout(r, 1000));

			const conf = await this.server.getPrimaryService(SVC_CONF);
			const ind1 = await conf.getCharacteristic(CHR_IND1);
			// libfuji: "CHR_IND1_UUID appears to change to 2,0 when WiFi service started, 1,0 when AP is
			// available". Issue #6 saw 01 80 after 6–8 s, so only the first byte is checked.
			const ready = new Promise<boolean>((resolve) => {
				const timer = setTimeout(() => done(false), timeoutMs);
				const onChange = () => {
					const v = ind1.value;
					if (v?.byteLength) log('info', `Wi-Fi state ${hex(v)}`);
					if (v?.byteLength && v.getUint8(0) === 1) done(true);
				};
				const done = (ok: boolean) => {
					clearTimeout(timer);
					ind1.removeEventListener('characteristicvaluechanged', onChange);
					resolve(ok);
				};
				ind1.addEventListener('characteristicvaluechanged', onChange);
			});

			const shutterSvc = await this.server.getPrimaryService(SVC_SHUTTER);
			await (
				await shutterSvc.getCharacteristic(CHR_WIFI_TRIGGER)
			).writeValueWithResponse(new Uint8Array([WIFI_FUNCTION[purpose], 0x00]));
			log('info', `Asked the camera to start Wi-Fi (${purpose}).`);
			if (!(await ready))
				log('warn', 'The camera did not report its access point as ready; reading it anyway.');

			const notx = await this.server.getPrimaryService(NOTX_SVC);
			const text = async (uuid: string) =>
				decodeText(await (await notx.getCharacteristic(uuid)).readValue());
			const ssid = await text(CHR_WIFI_SSID);
			const password = await text(CHR_WIFI_PASSWORD);
			if (!ssid) throw new Error('The camera did not report a Wi-Fi network name. Try again.');
			log('info', `Camera Wi-Fi: ${ssid}`);
			return { ssid, password };
		});
		this.busy = run.catch(() => {});
		return run;
	}

	async initialize() {}
	async connect() {}

	/** Set by the connection adapter so an intentional disconnect is not reported as a drop. */
	onClose?: () => void;

	async disconnect() {
		this.onClose?.();
		if (this.device.gatt?.connected) this.device.gatt.disconnect();
	}

	getCapabilities(): CameraCapabilities {
		return {
			liveView: false,
			capture: true,
			listPhotos: false,
			downloadPhoto: false,
			settings: false,
			battery: false
		};
	}

	getStatus(): CameraStatus {
		return { connection: this.device.gatt?.connected ? 'connected' : 'disconnected' };
	}

	getCameraInfo(): CameraInfo {
		return {
			model: this.device.name || 'Fujifilm camera',
			manufacturer: 'Fujifilm',
			simulated: false
		};
	}

	/** Full press then release, like a wired remote (furble shutterPress/shutterRelease). */
	async capturePhoto() {
		await this.send(SHUTTER_PRESS);
		await new Promise((r) => setTimeout(r, 200));
		await this.send(SHUTTER_RELEASE);
		return { simulated: false };
	}

	focusPress() {
		return this.send(SHUTTER_FOCUS);
	}

	focusRelease() {
		return this.send(SHUTTER_RELEASE);
	}

	private async writeShutter(param: Bytes) {
		await this.shutter.writeValueWithResponse(SHUTTER_CMD);
		await this.shutter.writeValueWithResponse(param);
	}

	/** Writes are serialized: GATT allows one operation at a time. */
	private send(param: Bytes) {
		const run = this.busy.then(() => this.writeShutter(param));
		this.busy = run.catch(() => {});
		return run;
	}

	getLiveView() {
		return null;
	}

	async listPhotos(): Promise<never> {
		throw new UnsupportedError('Photo listing needs Wi-Fi, which browsers cannot reach.');
	}

	async downloadPhoto(): Promise<never> {
		throw new UnsupportedError('Photo transfer needs Wi-Fi, which browsers cannot reach.');
	}

	getSettings(): CameraSettings {
		throw new UnsupportedError('Camera settings are not available over Bluetooth.');
	}

	async updateSettings(): Promise<CameraSettings> {
		throw new UnsupportedError('Camera settings are not available over Bluetooth.');
	}
}

/**
 * Runs furble's connect sequence on an already chosen device and returns a shutter-capable camera.
 * `identity` is the name the camera shows for this remote.
 */
export async function connectFujifilm(
	device: BluetoothDevice,
	opts: { identity: string; token: Bytes | null; signal?: AbortSignal; log: BleLog }
): Promise<FujifilmBleCamera> {
	const { log, signal } = opts;
	const gatt = device.gatt;
	if (!gatt) throw new UnsupportedError('This device has no GATT server.');

	// A GATT step can hang (unanswered OS pairing prompt, sleeping camera). Every step races the
	// abort signal, and aborting drops the link so Chrome cancels the pending operation.
	const aborted = new Promise<never>((_, reject) => {
		const stop = () => {
			if (gatt.connected) gatt.disconnect();
			reject(asError(signal?.reason));
		};
		if (signal?.aborted) stop();
		else signal?.addEventListener('abort', stop, { once: true });
	});
	aborted.catch(() => {});
	const step = <T>(p: Promise<T>) => Promise.race([p, aborted]);
	const chr = (svc: BluetoothRemoteGATTService, uuid: string) => step(svc.getCharacteristic(uuid));
	const write = async (svc: BluetoothRemoteGATTService, uuid: string, value: Bytes) =>
		step((await chr(svc, uuid)).writeValueWithResponse(value));

	log('info', `Connecting to ${device.name ?? 'camera'}…`);
	const server = await step(gatt.connect());

	const onValue = (e: Event) => {
		const c = e.target as BluetoothRemoteGATTCharacteristic;
		if (c.value) log('info', `Notify ${c.uuid.slice(0, 8)}: ${hex(c.value)}`);
	};
	const subscribe = async ({ svc, uuid, required }: Sub) => {
		try {
			const c = await chr(svc, uuid);
			c.addEventListener('characteristicvaluechanged', onValue);
			await step(c.startNotifications()); // handles both notify and indicate
		} catch (e) {
			if (required || signal?.aborted) throw e;
			log('warn', `Optional subscription ${uuid.slice(0, 8)} failed: ${String(e)}`);
		}
	};
	const name = new TextEncoder().encode(opts.identity);

	let variant: 'secure' | 'basic';
	const securePair = await step(server.getPrimaryService(SEC_PAIR_SVC).catch(() => null));

	if (securePair) {
		variant = 'secure';
		log('info', 'Secure pairing (newer firmware). Confirm the pairing code if one is shown.');
		// Reading the status characteristic requires encryption, so the OS bonds here.
		const statusChr = await chr(securePair, SEC_STATUS_CHR);
		const status = await step(statusChr.readValue());
		if (status.byteLength !== 4) throw new Error(`Unexpected camera status: ${hex(status)}`);
		log('info', `Camera status ${hex(status)}`);
		const ack = new Uint8Array([status.getUint8(0), status.getUint8(1), status.getUint8(2), 0x20]);
		await step(statusChr.writeValueWithResponse(ack));
		await write(securePair, CHR_IDEN, name);
		log('info', `Identified as ${opts.identity}.`);

		const conf = await step(server.getPrimaryService(SVC_CONF));
		const notx = await step(server.getPrimaryService(NOTX_SVC));
		for (const s of [
			{ svc: conf, uuid: CHR_IND1, required: true },
			{ svc: conf, uuid: CHR_IND2, required: true },
			{ svc: conf, uuid: CHR_NOT1, required: true },
			{ svc: conf, uuid: GEOTAG_UPDATE, required: true },
			{ svc: notx, uuid: NOT4_CHR, required: true },
			{ svc: notx, uuid: NOT5_CHR, required: true },
			{ svc: conf, uuid: NOT6_CHR, required: false },
			{ svc: notx, uuid: NOT7_CHR, required: false },
			{ svc: notx, uuid: NOT8_CHR, required: false },
			{ svc: notx, uuid: NOT9_CHR, required: false },
			{ svc: notx, uuid: NOT10_CHR, required: false },
			{ svc: notx, uuid: GEOTAG_SYNC_INTERVAL_CHR, required: true }
		])
			await subscribe(s);
		await write(notx, GEOTAG_SYNC_INTERVAL_CHR, GEOTAG_SYNC_INTERVAL);
	} else {
		variant = 'basic';
		if (!opts.token) {
			if (gatt.connected) gatt.disconnect();
			throw new UnsupportedError(
				'This camera uses the older token pairing. Put the camera in Bluetooth pairing mode and scan again. Reading the token needs Chrome’s advertisement API (chrome://flags → “Experimental Web Platform features”).'
			);
		}
		log('info', 'Token pairing (older firmware).');
		const pair = await step(server.getPrimaryService(SVC_PAIR));
		await write(pair, CHR_PAIR, opts.token);
		await write(pair, CHR_IDEN, name);
		log('info', `Paired and identified as ${opts.identity}.`);

		const conf = await step(server.getPrimaryService(SVC_CONF));
		for (const uuid of [CHR_IND1, CHR_IND2, CHR_NOT1, GEOTAG_UPDATE, CHR_IND3])
			await subscribe({ svc: conf, uuid, required: true });
	}

	const shutter = await chr(await step(server.getPrimaryService(SVC_SHUTTER)), CHR_SHUTTER);
	log('info', 'Shutter remote ready.');
	return new FujifilmBleCamera(device, server, shutter, variant);
}

/** UTF-8 string from a characteristic value, without trailing NUL padding. */
export function decodeText(v: DataView) {
	return new TextDecoder()
		.decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
		.split('\0')[0]
		.trim();
}

function asError(r: unknown) {
	return r instanceof Error
		? r
		: new DOMException(typeof r === 'string' ? r : 'Aborted', 'AbortError');
}
