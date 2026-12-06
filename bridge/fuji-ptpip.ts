/**
 * Fujifilm Wi-Fi client for the local bridge (raw TCP to 192.168.0.1:55740).
 *
 * Ported from libfuji by Daniel C (MIT licence, https://github.com/petabyt/libfuji) and its
 * dependency libpict (https://github.com/petabyt/libpict):
 * - Handshake: libfuji lib/fuji.c ptpip_fuji_connect_handshake_ (82-byte init packet).
 * - Framing: libpict src/libpict.h `PTP_IP_USB` ("TCP-based, but using USB-style packets
 *   (Fujifilm)"), i.e. after the init ack every packet is a USB container:
 *   u32 length, u16 type (1 command, 2 data, 3 response), u16 code, u32 transaction, payload.
 * - Setup: lib/fuji.c fuji_setup, fuji_config_init_mode, fuji_xapp_config_gallery,
 *   fuji_xapp_config_card, fuji_config_version. Thumb: fuji_get_thumb. Download:
 *   fuji_download_file_ex (GetPartialObject in 1 MiB chunks). Constants: lib/fujiptp.h.
 */
import net from 'node:net';

export const FUJI_PTP_IP = '192.168.0.1';
export const FUJI_CMD_PORT = 55740;
const FUJI_PROTOCOL_VERSION = 0x8f53e4f2;
const FUJI_GUID = [0x5d48a5ad, 0x0b7fb287, 0xd0ded5d3, 0x0];

const PTPIP_INIT_COMMAND_REQ = 0x1;
const PTPIP_INIT_COMMAND_ACK = 0x2;
const TYPE_COMMAND = 1;
const TYPE_DATA = 2;
const TYPE_RESPONSE = 3;

const OC_OPEN_SESSION = 0x1002;
const OC_GET_OBJECT_INFO = 0x1008;
const OC_GET_THUMB = 0x100a;
const OC_GET_DEVICE_PROP_VALUE = 0x1015;
const OC_SET_DEVICE_PROP_VALUE = 0x1016;
const OC_GET_PARTIAL_OBJECT = 0x101b;
/** GetObjectPropValue; with 0xD802 (CompressedObjectSize) gives a resized file's length (Fuji Bridge). */
const OC_GET_OBJECT_PROP_VALUE = 0x9803;
const OPC_COMPRESSED_OBJECT_SIZE = 0xd802;
const OC_FUJI_GET_FILTER_PROPS = 0x9050;
const OC_FUJI_GET_IMAGE_IMPORT_DATES = 0x9053;
const OC_FUJI_GET_PREVIEW_OBJECT_INFO = 0x9054;
const OC_FUJI_GET_PREVIEW_THUMB = 0x9055;

const DPC_EVENTS_LIST = 0xd212;
const DPC_OBJECT_COUNT = 0xd222;
const DPC_COMPRESS_SMALL = 0xd226;
const DPC_ENABLE_CORRECT_FILE_SIZE = 0xd227;
const DPC_UNKNOWN_D22B = 0xd22b;
/** XApp ObjectCompressionSetting: 1 = S, 0 = XS (Fuji Bridge bytes.rs RESIZE_RATE). */
const DPC_RESIZE_RATE = 0xd22e;
const DPC_STORAGE_ID = 0xd244;
const DPC_FILTERED_OBJECT_COUNT = 0xd620;
const DPC_FILTERED_OBJECT_HANDLES = 0xd621;
const DPC_CAMERA_STATE = 0xdf00;
const DPC_CLIENT_STATE = 0xdf01;
const DPC_REMOTE_VERSION = 0xdf24;
const DPC_REMOTE_GET_OBJECT_VERSION = 0xdf25;
const DPC_REMOTE_PHOTO_VIEW_EX_VERSION = 0xdf28;

// Camera states and client modes (lib/fujiptp.h).
const FUJI_WAIT_FOR_ACCESS = 0;
const FUJI_MULTIPLE_TRANSFER = 1;
const FUJI_FULL_ACCESS = 2;
const FUJI_PC_AUTO_SAVE = 3;
const FUJI_REMOTE_ACCESS = 6;
const FUJI_VIEW_MULTIPLE = 1;
const FUJI_VIEW_ALL_IMGS = 2;
const FUJI_OLD_REMOTE = 3;
const FUJI_REMOTE_MODE = 5;
const FUJI_MODE_REMOTE_IMG_VIEW_XAPP = 20;
const FUJI_CAM_CONNECT_REMOTE_VER = 0x2000c;
const FUJI_MAX_PARTIAL_OBJECT = 0x100000;

// Remote shooting. libfuji lib/fuji.c fuji_config_liveview, fuji_end_liveview, fuji_capture,
// ptp_fuji_read_liveview_frame; lib/fujiptp.h. libpict src/operations.c (open capture).
const OC_INITIATE_CAPTURE = 0x100e;
const OC_TERMINATE_OPEN_CAPTURE = 0x1018;
const OC_INITIATE_OPEN_CAPTURE = 0x101c;
const OC_FUJI_GET_PROPERTY_DESCRIPTORS = 0x902b;
const DPC_UNKNOWN_DF2A = 0xdf2a;
const FUJI_MODE_REMOTE_LIVE_VIEW_XAPP = 22;
const FUJI_EVENT_IP_PORT = 55741;
const FUJI_LIVEVIEW_IP_PORT = 55742;
const LIVEVIEW_HEADER = 18;

/**
 * Exposure over Wi-Fi, from fuji-cam-wifi-tool by hkr (public domain),
 * https://github.com/hkr/fuji-cam-wifi-tool lib/include/capabilities.hpp (property codes),
 * message.hpp (relative steps: 1 = up, 0 = down), settings.hpp/.cpp (value encodings).
 */
export const EXPOSURE_PROP = {
	aperture: 0x5007,
	exposureCompensation: 0x5010,
	iso: 0xd02a,
	shutterSpeed: 0xd240,
	battery: 0xd242
} as const;
const OC_STEP = { shutterSpeed: 0x902c, aperture: 0x902d, exposureCompensation: 0x902e } as const;
export type ExposureStep = keyof typeof OC_STEP;

export type RemoteExposure = {
	iso?: { value: number; auto: boolean };
	/** Seconds as text, e.g. "1/250" or "2". */
	shutterSpeed?: string;
	aperture?: number;
	/** EV, e.g. -0.7 */
	exposureCompensation?: number;
};

/** fuji-cam-wifi-tool settings.cpp to_string(...) for each property. */
export function decodeExposure(events: Map<number, number>): RemoteExposure {
	const out: RemoteExposure = {};
	const iso = events.get(EXPOSURE_PROP.iso);
	if (iso !== undefined && iso !== 0xffffffff)
		out.iso = { value: iso & 0x00ffffff, auto: (iso & 0x80000000) !== 0 };
	const ss = events.get(EXPOSURE_PROP.shutterSpeed);
	if (ss !== undefined && ss !== 0xffffffff) {
		const v = (ss & 0x0fffffff) / 1000;
		const n = Math.round(v * 10) / 10;
		out.shutterSpeed = ss & 0x80000000 ? `1/${n}` : `${n}`;
	}
	const f = events.get(EXPOSURE_PROP.aperture);
	if (f !== undefined && f !== 0xffff && f !== 0) out.aperture = f / 100;
	const ev = events.get(EXPOSURE_PROP.exposureCompensation);
	// Standard PTP ExposureBiasCompensation: int16 in 0.001 EV.
	if (ev !== undefined) out.exposureCompensation = Math.round(((ev << 16) >> 16) / 100) / 10;
	return out;
}

/** Splits live-view frames: 18-byte header whose first u32 is the total length, then a JPEG. */
/**
 * EXIF Orientation (IFD0 tag 0x0112) from the start of a JPEG, 1 when absent. Reads only the
 * first APP1 segment's TIFF header and IFD0, so a few KB of the file are enough (exifr refuses a
 * truncated APP1, and Fuji's is ~64 KB). Layout per the EXIF 2.3 / TIFF 6.0 specifications.
 */
export function jpegOrientation(head: Buffer): number {
	if (head.readUInt16BE(0) !== 0xffd8) return 1;
	let at = 2;
	while (at + 4 <= head.length && head[at] === 0xff) {
		const marker = head[at + 1];
		const len = head.readUInt16BE(at + 2);
		if (marker === 0xe1 && head.toString('latin1', at + 4, at + 10) === 'Exif\0\0') {
			const tiff = at + 10;
			const le = head.toString('latin1', tiff, tiff + 2) === 'II';
			const u16 = (o: number) => (le ? head.readUInt16LE(o) : head.readUInt16BE(o));
			const u32 = (o: number) => (le ? head.readUInt32LE(o) : head.readUInt32BE(o));
			const ifd = tiff + u32(tiff + 4);
			const count = u16(ifd);
			for (let i = 0; i < count && ifd + 14 + i * 12 <= head.length; i++) {
				const entry = ifd + 2 + i * 12;
				if (u16(entry) === 0x0112) return u16(entry + 8);
			}
			return 1;
		}
		at += 2 + len;
	}
	return 1;
}

export function splitFrames(buf: Buffer): { frames: Buffer[]; rest: Buffer } {
	const frames: Buffer[] = [];
	while (buf.length >= LIVEVIEW_HEADER) {
		const len = buf.readUInt32LE(0);
		if (len < LIVEVIEW_HEADER) return { frames, rest: Buffer.alloc(0) }; // lost sync; drop
		if (buf.length < len) break;
		frames.push(buf.subarray(LIVEVIEW_HEADER, len));
		buf = buf.subarray(len);
	}
	return { frames, rest: buf };
}

const PTP_RC_OK = 0x2001;
const PTP_RC_SESSION_ALREADY_OPENED = 0x201e;

export type FujiWifiPhoto = {
	handle: number;
	name: string;
	size: number;
	mime: string;
	captureDate?: string;
};

type Response = { code: number; params: number[]; data: Buffer };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hex = (b: Buffer) => b.subarray(0, 64).toString('hex') + (b.length > 64 ? '…' : '');

/** Fuji's 82-byte init packet (libfuji struct FujiInitPacket). */
export function initPacket(clientName: string): Buffer {
	const p = Buffer.alloc(0x52);
	p.writeUInt32LE(0x52, 0);
	p.writeUInt32LE(PTPIP_INIT_COMMAND_REQ, 4);
	p.writeUInt32LE(FUJI_PROTOCOL_VERSION, 8);
	FUJI_GUID.forEach((g, i) => p.writeUInt32LE(g, 12 + i * 4));
	// 54-byte UTF-16LE name, NUL-terminated (26 characters max).
	p.write(clientName.slice(0, 26), 28, 'utf16le');
	return p;
}

/** One USB-style container (libpict PTP_IP_USB). */
export function container(
	type: number,
	code: number,
	tid: number,
	payload: Buffer = Buffer.alloc(0)
) {
	const head = Buffer.alloc(12);
	head.writeUInt32LE(12 + payload.length, 0);
	head.writeUInt16LE(type, 4);
	head.writeUInt16LE(code, 6);
	head.writeUInt32LE(tid, 8);
	return Buffer.concat([head, payload]);
}

/** Event list (GetDevicePropValue 0xD212): u16 count, then (u16 code, u32 value). */
export function parseEvents(d: Buffer): Map<number, number> {
	const events = new Map<number, number>();
	if (d.length < 2) return events;
	const n = d.readUInt16LE(0);
	for (let i = 0; i < n && 2 + i * 6 + 6 <= d.length; i++)
		events.set(d.readUInt16LE(2 + i * 6), d.readUInt32LE(4 + i * 6));
	return events;
}

function decodeUtf16Le(buf: Buffer): string {
	const raw = buf.toString('utf16le');
	const nul = raw.indexOf('\0');
	return (nul === -1 ? raw : raw.slice(0, nul)).trim();
}

/** PTP string: u8 character count (including NUL), then UTF-16LE. */
function decodePtpString(buf: Buffer, offset: number): { value: string; next: number } {
	if (offset >= buf.length) return { value: '', next: offset };
	const end = Math.min(offset + 1 + buf.readUInt8(offset) * 2, buf.length);
	return { value: decodeUtf16Le(buf.subarray(offset + 1, end)), next: end };
}

function formatPtpDate(raw: string): string | undefined {
	// PTP datetime: YYYYMMDDTHHMMSS(.s)
	const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(raw);
	return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : undefined;
}

function mimeFromName(name: string): string {
	const lower = name.toLowerCase();
	if (lower.endsWith('.raf')) return 'image/x-fuji-raf';
	if (lower.endsWith('.mov')) return 'video/quicktime';
	if (lower.endsWith('.mp4')) return 'video/mp4';
	return 'image/jpeg';
}

const u16 = (v: number) => {
	const b = Buffer.alloc(2);
	b.writeUInt16LE(v);
	return b;
};
const u32 = (v: number) => {
	const b = Buffer.alloc(4);
	b.writeUInt32LE(v >>> 0);
	return b;
};
/** ptp_parse_prop_value: value of a 1, 2 or 4 byte property, -1 when empty. */
const propValue = (d: Buffer) =>
	d.length >= 4 ? d.readUInt32LE(0) : d.length >= 2 ? d.readUInt16LE(0) : d.length ? d[0] : -1;

/** Reads whole length-prefixed packets from the socket. */
class PacketReader {
	private buf = Buffer.alloc(0);
	private waiters: Array<{ resolve: (pkt: Buffer) => void; reject: (err: Error) => void }> = [];
	private closedError: Error | null = null;

	constructor(socket: net.Socket) {
		socket.on('data', (chunk: Buffer) => {
			this.buf = Buffer.concat([this.buf, chunk]);
			this.drain();
		});
		socket.on('error', (err) => this.failAll(err));
		socket.on('close', () => this.failAll(new Error('Camera closed the Wi-Fi connection.')));
	}

	private drain() {
		while (this.waiters.length > 0 && this.buf.length >= 4) {
			const len = this.buf.readUInt32LE(0);
			if (len < 8) return this.failAll(new Error(`Invalid packet length: ${len}`));
			if (this.buf.length < len) return;
			const pkt = this.buf.subarray(0, len);
			this.buf = this.buf.subarray(len);
			this.waiters.shift()!.resolve(pkt);
		}
	}

	private failAll(err: Error) {
		if (!this.closedError) this.closedError = err;
		while (this.waiters.length > 0) this.waiters.shift()!.reject(err);
	}

	next(timeoutMs: number): Promise<Buffer> {
		if (this.closedError) return Promise.reject(this.closedError);
		return new Promise((resolve, reject) => {
			const waiter = {
				resolve: (pkt: Buffer) => {
					clearTimeout(timer);
					resolve(pkt);
				},
				reject: (err: Error) => {
					clearTimeout(timer);
					reject(err);
				}
			};
			const timer = setTimeout(() => {
				this.waiters = this.waiters.filter((w) => w !== waiter);
				reject(new Error(`Camera did not answer within ${timeoutMs / 1000} s.`));
			}, timeoutMs);
			this.waiters.push(waiter);
			this.drain();
		});
	}
}

export class FujiPtpIpClient {
	private socket: net.Socket | null = null;
	private reader: PacketReader | null = null;
	private transaction = 0;
	private queue: Promise<unknown> = Promise.resolve();
	private handles: number[] = [];
	private objectInfoCache = new Map<number, FujiWifiPhoto>();
	private xapp = true;
	private cameraState = -1;
	private numObjects = -1;
	private remoteVersion = -1;
	private log: (msg: string) => void;
	cameraName = 'Fujifilm camera';
	/** Remote (live view) mode: open-capture transaction and the two extra sockets. */
	private remote: { openTid: number; sockets: net.Socket[]; frame: Buffer | null } | null = null;
	private frameListeners = new Set<(jpeg: Buffer) => void>();

	/** `log` receives a hex trace of every packet (first 64 bytes only). */
	constructor(log: (msg: string) => void = () => {}) {
		this.log = log;
	}

	get connected(): boolean {
		return this.socket !== null && !this.socket.destroyed;
	}

	private enqueue<T>(job: () => Promise<T>): Promise<T> {
		const next = this.queue.then(job);
		this.queue = next.catch(() => {});
		return next;
	}

	/**
	 * `xapp`: the camera's Wi-Fi was started over Bluetooth like the official app does, which
	 * selects libfuji's XApp flow (FUJI_FEATURE_XAPP_WIRELESS_COMM).
	 */
	async connect(
		host = FUJI_PTP_IP,
		port = FUJI_CMD_PORT,
		clientName = 'FujiConnect',
		xapp = true
	): Promise<void> {
		this.handles = [];
		this.objectInfoCache.clear();
		this.xapp = xapp;
		// Fuji Bridge (MIT, docs/DEVELOPMENT.md): the camera often drops or ignores the first
		// init; send it again on a new socket. Verified on an X-T30 III: the retry is acked.
		const delays = [0, 1000, 2000, 4000, 4000];
		for (let attempt = 0; ; attempt++) {
			await this.disconnect();
			await sleep(delays[attempt]);
			try {
				await this.open(host, port);
				await this.handshake(clientName);
				break;
			} catch (e) {
				this.log(`init attempt ${attempt + 1} failed: ${String(e)}`);
				if (attempt === delays.length - 1) {
					await this.disconnect();
					throw e;
				}
			}
		}
		try {
			await sleep(50); // libfuji: at least 50 ms before OpenSession
			await this.setup();
		} catch (e) {
			this.log(`setup failed: ${String(e)}`);
			await this.disconnect();
			throw e;
		}
	}

	private async open(host: string, port: number) {
		const socket = await new Promise<net.Socket>((resolve, reject) => {
			const s = net.createConnection({ host, port });
			const timer = setTimeout(() => {
				s.destroy();
				reject(new Error(`Timed out connecting to ${host}:${port}.`));
			}, 5000);
			s.once('connect', () => {
				clearTimeout(timer);
				s.setNoDelay(true);
				resolve(s);
			});
			s.once('error', (err) => {
				clearTimeout(timer);
				reject(err);
			});
		});
		this.socket = socket;
		this.reader = new PacketReader(socket);
	}

	async disconnect(): Promise<void> {
		this.closeRemoteSockets();
		const s = this.socket;
		this.socket = null;
		this.reader = null;
		if (!s || s.destroyed) return;
		// libfuji goodbye packet.
		s.end(Buffer.from([0x08, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff]));
		setTimeout(() => s.destroy(), 500).unref();
	}

	private async handshake(clientName: string): Promise<void> {
		if (!this.socket || !this.reader) throw new Error('Not connected.');
		const pkt = initPacket(clientName);
		this.log(`→ init ${hex(pkt)}`);
		this.socket.write(pkt);
		// Acked within ~50 ms when accepted; a silent camera gets a fresh socket and init.
		const resp = await this.reader.next(8000);
		this.log(`← init ${hex(resp)}`);
		const type = resp.readUInt32LE(4);
		if (type !== PTPIP_INIT_COMMAND_ACK)
			throw new Error(`Camera refused the connection (type ${type}).`);
		const name = resp.length > 28 ? decodeUtf16Le(resp.subarray(28)) : '';
		if (name) this.cameraName = name;
	}

	private async send(
		code: number,
		params: number[] = [],
		out?: Buffer,
		timeoutMs = 10_000
	): Promise<Response> {
		if (!this.socket || !this.reader) throw new Error('Not connected.');
		// libfuji: OpenSession always uses transaction 1.
		const tid = code === OC_OPEN_SESSION ? (this.transaction = 1) : ++this.transaction;
		const cmd = container(TYPE_COMMAND, code, tid, Buffer.concat(params.map(u32)));
		this.log(`→ ${hex(cmd)}`);
		this.socket.write(cmd);
		if (out) {
			const data = container(TYPE_DATA, code, tid, out);
			this.log(`→ ${hex(data)}`);
			this.socket.write(data);
		}
		const chunks: Buffer[] = [];
		for (;;) {
			const pkt = await this.reader.next(timeoutMs);
			if (pkt.length === 8 && pkt.readUInt32LE(4) === 0xffffffff)
				throw new Error('Camera ended the session.');
			const type = pkt.readUInt16LE(4);
			if (type === TYPE_DATA) {
				this.log(`← data ${pkt.length - 12} B ${hex(pkt.subarray(12))}`);
				chunks.push(pkt.subarray(12));
			} else if (type === TYPE_RESPONSE) {
				this.log(`← ${hex(pkt)}`);
				const respParams: number[] = [];
				for (let off = 12; off + 4 <= pkt.length; off += 4) respParams.push(pkt.readUInt32LE(off));
				return { code: pkt.readUInt16LE(6), params: respParams, data: Buffer.concat(chunks) };
			} else {
				this.log(`← ? ${hex(pkt)}`);
			}
		}
	}

	private async check(code: number, params: number[] = [], out?: Buffer, timeoutMs?: number) {
		const res = await this.send(code, params, out, timeoutMs);
		if (res.code !== PTP_RC_OK) {
			const args = params.map((p) => `0x${p.toString(16)}`).join(', ');
			throw new Error(`0x${code.toString(16)}(${args}) failed: 0x${res.code.toString(16)}`);
		}
		return res;
	}

	private async getProp(prop: number) {
		return (await this.check(OC_GET_DEVICE_PROP_VALUE, [prop])).data;
	}

	private setProp16(prop: number, v: number, timeoutMs?: number) {
		return this.check(OC_SET_DEVICE_PROP_VALUE, [prop], u16(v), timeoutMs);
	}

	private setProp32(prop: number, v: number) {
		return this.check(OC_SET_DEVICE_PROP_VALUE, [prop], u32(v));
	}

	/** fuji_get_events: camera state and object count. */
	private async pollEvents() {
		const events = parseEvents(await this.getProp(DPC_EVENTS_LIST));
		const state = events.get(DPC_CAMERA_STATE);
		const count = events.get(DPC_OBJECT_COUNT);
		if (state !== undefined) this.cameraState = state;
		if (count !== undefined) this.numObjects = count;
	}

	/** fuji_setup, after the handshake. */
	private async setup(): Promise<void> {
		const open = await this.send(OC_OPEN_SESSION, [1]);
		if (open.code !== PTP_RC_OK && open.code !== PTP_RC_SESSION_ALREADY_OPENED) {
			throw new Error(`OpenSession failed: 0x${open.code.toString(16)}`);
		}

		this.cameraState = -1;
		this.numObjects = -1;
		await this.pollEvents();
		// "Press OK to allow access": wait up to a minute for the user.
		for (let i = 0; i < 600 && this.cameraState <= FUJI_WAIT_FOR_ACCESS; i++) {
			await sleep(100);
			await this.pollEvents();
		}
		if (this.cameraState <= FUJI_WAIT_FOR_ACCESS)
			throw new Error('The camera did not allow access. Press OK on the camera and try again.');

		await this.getProp(DPC_REMOTE_GET_OBJECT_VERSION);
		this.remoteVersion = propValue(await this.getProp(DPC_REMOTE_VERSION));
		this.log(
			`camera state ${this.cameraState}, objects ${this.numObjects}, remote version 0x${this.remoteVersion.toString(16)}`
		);
		// libfuji shim: old remote versions after a Bluetooth handoff use the classic flow.
		if (this.remoteVersion !== -1 && this.remoteVersion < 0x20007) this.xapp = false;

		// fuji_config_init_mode. Newer cameras may show a Yes/No dialog; allow a minute.
		await this.setProp16(DPC_CLIENT_STATE, this.initMode(), 60_000);
		await this.pollEvents();

		if (this.xapp) {
			await this.configXAppGallery();
		} else {
			if (this.cameraState === FUJI_MULTIPLE_TRANSFER) return;
			// fuji_config_version: remote cameras get the newest supported version.
			if (this.cameraState !== FUJI_PC_AUTO_SAVE && this.remoteVersion !== -1)
				await this.setProp32(DPC_REMOTE_VERSION, FUJI_CAM_CONNECT_REMOTE_VER);
			// Classic flow: object handles are 1..N (N from event 0xD222).
			this.handles = Array.from({ length: Math.max(0, this.numObjects) }, (_, i) => i + 1);
		}
		this.log(`${this.handles.length} photos (${this.xapp ? 'XApp' : 'classic'} flow)`);
	}

	private initMode(): number {
		if (this.xapp) return FUJI_MODE_REMOTE_IMG_VIEW_XAPP;
		if (this.remoteVersion !== -1 || this.cameraState === FUJI_REMOTE_ACCESS)
			return FUJI_REMOTE_MODE;
		if (this.cameraState === FUJI_MULTIPLE_TRANSFER) return FUJI_VIEW_MULTIPLE;
		if (this.cameraState === FUJI_FULL_ACCESS) return FUJI_VIEW_ALL_IMGS;
		if (this.cameraState === FUJI_PC_AUTO_SAVE) return FUJI_OLD_REMOTE;
		return FUJI_VIEW_ALL_IMGS;
	}

	/** fuji_xapp_config_gallery + fuji_xapp_config_card. */
	private async configXAppGallery(): Promise<void> {
		const ver = propValue(await this.getProp(DPC_REMOTE_PHOTO_VIEW_EX_VERSION));
		await this.setProp32(DPC_REMOTE_PHOTO_VIEW_EX_VERSION, ver);
		await this.setProp16(DPC_COMPRESS_SMALL, 0);
		await this.setProp16(DPC_ENABLE_CORRECT_FILE_SIZE, 0);
		// fuji_config_card: only reads the storage id (multi-slot cameras).
		await this.send(OC_GET_DEVICE_PROP_VALUE, [DPC_STORAGE_ID]);

		const preview = await this.send(OC_FUJI_GET_PREVIEW_OBJECT_INFO, [0x10000001]);
		if (preview.code !== PTP_RC_OK) return; // 0x2013: no card inserted
		await this.check(OC_FUJI_GET_PREVIEW_THUMB, [0x10000001]);
		await this.check(OC_FUJI_GET_FILTER_PROPS);
		await this.getProp(DPC_UNKNOWN_D22B);
		await this.check(OC_FUJI_GET_IMAGE_IMPORT_DATES, [0, 30000]);
		await this.getProp(DPC_FILTERED_OBJECT_COUNT);

		// u32 count, then u32 handles.
		const d = await this.getProp(DPC_FILTERED_OBJECT_HANDLES);
		const n = d.length >= 4 ? d.readUInt32LE(0) : 0;
		this.handles = [];
		for (let i = 0; i < n && 8 + i * 4 <= d.length; i++)
			this.handles.push(d.readUInt32LE(4 + i * 4));
	}

	private async getObjectInfo(handle: number): Promise<FujiWifiPhoto> {
		const cached = this.objectInfoCache.get(handle);
		if (cached) return cached;
		const { data } = await this.check(OC_GET_OBJECT_INFO, [handle]);
		if (data.length < 53) throw new Error(`Object info for 0x${handle.toString(16)} is too short.`);
		// PTP ObjectInfo: compressed size at 8, filename string at 52, then capture date.
		const filename = decodePtpString(data, 52);
		const capture = decodePtpString(data, filename.next);
		const info = {
			handle,
			name: filename.value || `DSCF${handle.toString(16)}.JPG`,
			size: data.readUInt32LE(8),
			mime: mimeFromName(filename.value),
			captureDate: formatPtpDate(capture.value)
		};
		this.objectInfoCache.set(handle, info);
		return info;
	}

	listPhotos(): Promise<FujiWifiPhoto[]> {
		return this.enqueue(async () => {
			const items: FujiWifiPhoto[] = [];
			for (const handle of this.handles) {
				try {
					items.push(await this.getObjectInfo(handle));
				} catch (e) {
					this.log(`skip 0x${handle.toString(16)}: ${String(e)}`);
				}
			}
			return items;
		});
	}

	getThumb(handle: number): Promise<Buffer> {
		return this.enqueue(async () => {
			// libfuji: GetThumb blocks forever on newer cameras unless GetObjectInfo came first,
			// so send it now even when the info is cached (verified on an X-T30 III).
			this.objectInfoCache.delete(handle);
			await this.getObjectInfo(handle);
			return (await this.check(OC_GET_THUMB, [handle])).data;
		});
	}

	/**
	 * EXIF orientation of the original. The camera's thumbnail and resized copy are never rotated
	 * and carry no orientation tag (fuji-bridge reads the file head for the same reason), so the
	 * first 4 KB of the original are read with GetPartialObject.
	 */
	getOrientation(handle: number): Promise<number> {
		return this.enqueue(async () => {
			if (this.xapp) await this.setProp16(DPC_COMPRESS_SMALL, 2); // 2: the original bytes
			const { data } = await this.check(OC_GET_PARTIAL_OBJECT, [handle, 0, 4096]);
			return jpegOrientation(data);
		});
	}

	/**
	 * A copy resized by the camera itself, far smaller than the original, so a photo opens in about
	 * a second over Wi-Fi. XApp's Resize setting as documented by Fuji Bridge (MIT,
	 * docs/DEVELOPMENT.md and crates/fuji-core/src/session.rs): D22E = 0 (XS), D227 = 1, D226 = 1,
	 * length from GetObjectPropValue(0xD802); the camera may announce the original's length and
	 * repeat the last bytes past the real end, so reading stops at the JPEG end marker.
	 */
	getResized(handle: number): Promise<Buffer> {
		return this.enqueue(async () => {
			await this.setProp16(DPC_RESIZE_RATE, 0);
			await this.setProp16(DPC_ENABLE_CORRECT_FILE_SIZE, 1);
			await this.setProp16(DPC_COMPRESS_SMALL, 1);
			try {
				this.objectInfoCache.delete(handle);
				let { size } = await this.getObjectInfo(handle);
				this.objectInfoCache.delete(handle); // that size belongs to the resized copy
				const r = await this.send(OC_GET_OBJECT_PROP_VALUE, [handle, OPC_COMPRESSED_OBJECT_SIZE]);
				if (r.code === PTP_RC_OK && r.data.length >= 4) {
					const resized = r.data.readUInt32LE(0);
					if (resized > 0 && resized < size) size = resized;
				}
				const parts: Buffer[] = [];
				let read = 0;
				while (read < size) {
					const want = Math.min(size - read, FUJI_MAX_PARTIAL_OBJECT);
					const { data } = await this.check(
						OC_GET_PARTIAL_OBJECT,
						[handle, read, want],
						undefined,
						30_000
					);
					if (!data.length) break;
					parts.push(data);
					read += data.length;
					const end = data.subarray(-2);
					if (data.length < want && end[0] === 0xff && end[1] === 0xd9) break;
				}
				const jpeg = Buffer.concat(parts);
				const eoi = jpeg.lastIndexOf(Buffer.from([0xff, 0xd9]));
				if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || eoi < 0)
					throw new Error('Resized copy is not a whole JPEG.');
				this.log(`resized 0x${handle.toString(16)}: ${eoi + 2} B`);
				return jpeg.subarray(0, eoi + 2);
			} finally {
				await this.setProp16(DPC_COMPRESS_SMALL, 2).catch(() => {});
				await this.setProp16(DPC_ENABLE_CORRECT_FILE_SIZE, 0).catch(() => {});
			}
		});
	}

	/** fuji_download_file_ex: GetPartialObject in 1 MiB chunks. */
	getPhoto(handle: number): Promise<Buffer> {
		return this.enqueue(async () => {
			if (this.xapp) {
				await this.setProp16(DPC_COMPRESS_SMALL, 2); // 2: not compressed for phones
			} else {
				await this.pollEvents();
				await this.setProp16(DPC_ENABLE_CORRECT_FILE_SIZE, 1, 30_000);
			}
			try {
				this.objectInfoCache.delete(handle); // the size depends on the settings above
				const { size } = await this.getObjectInfo(handle);
				const parts: Buffer[] = [];
				let read = 0;
				while (read < size) {
					const want = Math.min(size - read, FUJI_MAX_PARTIAL_OBJECT);
					const { data } = await this.check(
						OC_GET_PARTIAL_OBJECT,
						[handle, read, want],
						undefined,
						60_000
					);
					if (!data.length) throw new Error('Camera sent an empty chunk.');
					parts.push(data);
					read += data.length;
				}
				return Buffer.concat(parts);
			} finally {
				if (this.xapp) await this.setProp16(DPC_COMPRESS_SMALL, 2).catch(() => {});
				else await this.setProp16(DPC_ENABLE_CORRECT_FILE_SIZE, 0).catch(() => {});
			}
		});
	}

	get remoteActive() {
		return this.remote !== null;
	}

	/** Latest live-view JPEG, and a subscription for new ones. */
	get lastFrame() {
		return this.remote?.frame ?? null;
	}
	onFrame(fn: (jpeg: Buffer) => void) {
		this.frameListeners.add(fn);
		return () => this.frameListeners.delete(fn);
	}

	private closeRemoteSockets() {
		for (const s of this.remote?.sockets ?? []) s.destroy();
		this.remote = null;
	}

	/** fuji_config_liveview (XApp transport, first switch): remote mode, open capture, sockets. */
	startRemote(): Promise<void> {
		return this.enqueue(async () => {
			if (this.remote) return;
			const host = this.socket?.remoteAddress ?? FUJI_PTP_IP;
			await this.setProp16(DPC_CAMERA_STATE, FUJI_REMOTE_ACCESS);
			await this.setProp16(DPC_CLIENT_STATE, FUJI_MODE_REMOTE_LIVE_VIEW_XAPP, 30_000);
			const df2a = propValue(await this.getProp(DPC_UNKNOWN_DF2A));
			await this.setProp32(DPC_UNKNOWN_DF2A, df2a);
			if (this.remoteVersion !== -1) {
				await this.send(OC_FUJI_GET_PROPERTY_DESCRIPTORS);
				const openTid = this.transaction + 1;
				await this.check(OC_INITIATE_OPEN_CAPTURE, [0, 0], undefined, 30_000);
				await this.pollEvents();
				await sleep(50);
				const sockets = await Promise.all(
					[FUJI_EVENT_IP_PORT, FUJI_LIVEVIEW_IP_PORT].map(
						(port) =>
							new Promise<net.Socket>((resolve, reject) => {
								const s = net.createConnection({ host, port }, () => resolve(s));
								s.once('error', reject);
								setTimeout(() => reject(new Error(`No answer on port ${port}.`)), 5000).unref();
							})
					)
				);
				this.remote = { openTid, sockets, frame: null };
				// Event socket: kept open and drained, as libfuji does not read it either.
				sockets[0].on('data', () => {});
				let pending: Buffer = Buffer.alloc(0);
				sockets[1].on('data', (d: Buffer) => {
					const { frames, rest } = splitFrames(Buffer.concat([pending, d]));
					pending = rest;
					const last = frames.at(-1);
					if (!last || !this.remote) return;
					this.remote.frame = last;
					for (const fn of this.frameListeners) fn(last);
				});
				for (const s of sockets) s.on('error', (e) => this.log(`remote socket: ${String(e)}`));
			} else {
				this.remote = { openTid: 0, sockets: [], frame: null };
			}
			this.log('remote mode on');
		});
	}

	/** fuji_end_liveview + fuji_config_image_gallery (XApp): back to browsing photos. */
	stopRemote(): Promise<void> {
		return this.enqueue(async () => {
			if (!this.remote) return;
			const { openTid } = this.remote;
			this.closeRemoteSockets();
			if (this.remoteVersion !== -1) {
				await this.pollEvents();
				await this.check(OC_TERMINATE_OPEN_CAPTURE, [openTid]).catch((e: unknown) =>
					this.log(`terminate capture: ${String(e)}`)
				);
			}
			await this.pollEvents();
			await this.setProp16(DPC_CAMERA_STATE, FUJI_REMOTE_ACCESS);
			await this.pollEvents();
			await this.pollEvents();
			await this.setProp16(DPC_CLIENT_STATE, FUJI_MODE_REMOTE_IMG_VIEW_XAPP, 30_000);
			await this.configXAppGallery();
			await this.pollEvents();
			this.objectInfoCache.clear();
			this.log('remote mode off');
		});
	}

	/** Current exposure from the event list (fuji_get_events). */
	exposure(): Promise<RemoteExposure> {
		return this.enqueue(async () =>
			decodeExposure(parseEvents(await this.getProp(DPC_EVENTS_LIST)))
		);
	}

	/** fuji_capture: InitiateCapture(0, 0). The photo is saved on the camera's card. */
	capture(): Promise<void> {
		return this.enqueue(async () => {
			if (!this.remote) throw new Error('Start remote mode first.');
			await this.check(OC_INITIATE_CAPTURE, [0, 0], undefined, 30_000);
		});
	}

	/** One step up or down (fuji-cam-wifi-tool update_setting with a direction). */
	step(what: ExposureStep, up: boolean): Promise<void> {
		return this.enqueue(async () => {
			if (!this.remote) throw new Error('Start remote mode first.');
			// make_static_message(type, dir, 0, 0, 0): four payload bytes, i.e. one u32 parameter.
			await this.check(OC_STEP[what], [up ? 1 : 0]);
		});
	}

	/** Manual ISO (fuji-cam-wifi-tool update_setting(property_iso, value)). */
	setIso(value: number): Promise<void> {
		return this.enqueue(async () => {
			if (!this.remote) throw new Error('Start remote mode first.');
			await this.setProp32(EXPOSURE_PROP.iso, value);
		});
	}
}
