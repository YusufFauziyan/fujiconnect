import { describe, expect, it } from 'vitest';
import { connectFujifilm, decodeText, hex, tokenFromManufacturerData } from './fujifilm-ble.js';

/** Minimal fake GATT camera that records every write and subscription. */
function fakeCamera(opts: { secure: boolean; status?: number[]; hangOnRead?: boolean }) {
	const writes: string[] = [];
	const subs: string[] = [];
	const enc = (t: string) => new DataView(new TextEncoder().encode(t).buffer);
	const reads: Record<string, () => DataView> = {
		f557d96b: () => new DataView(new Uint8Array(opts.status ?? [0x07, 0x96, 0x00, 0x00]).buffer),
		bf6dc9cf: () => enc('FUJIFILM-X-T30III-1234\0\0'),
		e809256a: () => enc('abcd1234')
	};
	// One object per characteristic, like Chrome, so listeners see later notifications.
	const chrs = new Map<string, ReturnType<typeof makeChr>>();
	const makeChr = (uuid: string) => {
		const listeners: ((e: { target: unknown }) => void)[] = [];
		const c = {
			uuid,
			value: null as DataView | null,
			addEventListener: (_: string, f: (e: { target: unknown }) => void) => void listeners.push(f),
			removeEventListener: (_: string, f: (e: { target: unknown }) => void) =>
				void listeners.splice(listeners.indexOf(f), 1),
			notify(v: number[]) {
				c.value = new DataView(new Uint8Array(v).buffer);
				for (const f of [...listeners]) f({ target: c });
			},
			readValue: async () =>
				opts.hangOnRead
					? new Promise<DataView>(() => {})
					: (reads[uuid.slice(0, 8)]?.() ?? new DataView(new ArrayBuffer(0))),
			writeValueWithResponse: async (v: Uint8Array) => {
				writes.push(`${uuid.slice(0, 8)} ${hex(v)}`);
				// The camera reports "service started" (2,0), then "access point ready" (1,80).
				if (uuid.startsWith('600655e6')) {
					setTimeout(() => chr('a68e3f66').notify([0x02, 0x00]), 5);
					setTimeout(() => chr('a68e3f66').notify([0x01, 0x80]), 10);
				}
			},
			startNotifications: async () => void subs.push(uuid.slice(0, 8))
		};
		return c;
	};
	const chr = (uuid: string) => {
		const key = [...chrs.keys()].find((k) => k.startsWith(uuid)) ?? uuid;
		if (!chrs.has(key)) chrs.set(key, makeChr(key));
		return chrs.get(key)!;
	};
	const svc = (uuid: string) => ({ uuid, getCharacteristic: async (c: string) => chr(c) });
	const gatt = {
		connected: true,
		connect: async () => server,
		disconnect() {
			gatt.connected = false;
		}
	};
	const server = {
		getPrimaryService: async (uuid: string) => {
			if (uuid.startsWith('123d8f06') && !opts.secure) throw new Error('not found');
			return svc(uuid);
		}
	};
	const device = { name: 'X-T30 III', gatt } as unknown as BluetoothDevice;
	return { device, writes, subs };
}

const log = () => {};

describe('fujifilm-ble (furble port)', () => {
	it('reads the basic pairing token from manufacturer data', () => {
		const ok = new DataView(new Uint8Array([0x02, 0xaa, 0xbb, 0xcc, 0xdd]).buffer);
		expect(hex(tokenFromManufacturerData(ok)!)).toBe('aa bb cc dd');
		expect(tokenFromManufacturerData(new DataView(new Uint8Array([0x03, 1, 2, 3, 4]).buffer))).toBe(
			null
		);
		expect(tokenFromManufacturerData(undefined)).toBe(null);
	});

	it('secure flow: acks status with 0x20, identifies, sets geotag interval, releases shutter', async () => {
		const cam = fakeCamera({ secure: true });
		const camera = await connectFujifilm(cam.device, {
			identity: 'fujicn-abcde',
			token: null,
			log
		});
		expect(camera.variant).toBe('secure');
		expect(cam.writes.slice(0, 3)).toEqual([
			'f557d96b 07 96 00 20',
			`85b9163e ${hex(new TextEncoder().encode('fujicn-abcde'))}`,
			'c95d91ae 0a 00'
		]);
		expect(cam.subs).toEqual([
			'a68e3f66',
			'bd17ba04',
			'f9150137',
			'ad06c7b7',
			'bf6dc9cf',
			'75823784',
			'e6692c5c',
			'aab609c4',
			'2a125640',
			'82a9f452',
			'deef7187',
			'c95d91ae'
		]);
		await camera.capturePhoto();
		expect(cam.writes.slice(3)).toEqual([
			'7fcf49c6 01 00',
			'7fcf49c6 02 00',
			'7fcf49c6 01 00',
			'7fcf49c6 00 00'
		]);
	});

	it('basic flow: writes the token, then identifies; refuses without a token', async () => {
		const cam = fakeCamera({ secure: false });
		const token = new Uint8Array([1, 2, 3, 4]);
		const camera = await connectFujifilm(cam.device, { identity: 'fujicn-abcde', token, log });
		expect(camera.variant).toBe('basic');
		expect(cam.writes[0]).toBe('aba356eb 01 02 03 04');
		expect(cam.subs).toEqual(['a68e3f66', 'bd17ba04', 'f9150137', 'ad06c7b7', '049ec406']);

		const none = fakeCamera({ secure: false });
		await expect(connectFujifilm(none.device, { identity: 'x', token: null, log })).rejects.toThrow(
			/token pairing/
		);
	});

	it('aborting a hung step (e.g. unanswered pairing prompt) rejects and drops the link', async () => {
		const cam = fakeCamera({ secure: true, hangOnRead: true });
		const ac = new AbortController();
		const p = connectFujifilm(cam.device, { identity: 'x', token: null, log, signal: ac.signal });
		setTimeout(() => ac.abort(new DOMException('Cancelled by user', 'AbortError')), 20);
		await expect(p).rejects.toMatchObject({ name: 'AbortError' });
		expect(cam.device.gatt!.connected).toBe(false);
	});

	it('starts the camera Wi-Fi (libfuji): release shutter, write 03 00 (browse), wait for AP, read credentials', async () => {
		const cam = fakeCamera({ secure: true });
		const camera = await connectFujifilm(cam.device, { identity: 'x', token: null, log });
		const before = cam.writes.length;
		const wifi = await camera.startWifi(log, 'browse', 2000);
		expect(cam.writes.slice(before)).toEqual([
			'7fcf49c6 01 00',
			'7fcf49c6 00 00',
			'600655e6 03 00'
		]);
		expect(wifi).toEqual({ ssid: 'FUJIFILM-X-T30III-1234', password: 'abcd1234' });
	});

	it('serializes concurrent startWifi calls without overlapping GATT writes', async () => {
		const cam = fakeCamera({ secure: true });
		const camera = await connectFujifilm(cam.device, { identity: 'x', token: null, log });
		const before = cam.writes.length;
		const [first, second] = await Promise.all([
			camera.startWifi(log, 'browse', 2000),
			camera.startWifi(log, 'browse', 2000)
		]);
		expect(first.ssid).toBe('FUJIFILM-X-T30III-1234');
		expect(second.ssid).toBe('FUJIFILM-X-T30III-1234');
		expect(cam.writes.slice(before)).toEqual([
			'7fcf49c6 01 00',
			'7fcf49c6 00 00',
			'600655e6 03 00',
			'7fcf49c6 01 00',
			'7fcf49c6 00 00',
			'600655e6 03 00'
		]);
	});

	it('decodes NUL-padded strings', () => {
		const v = new DataView(new Uint8Array([0x41, 0x42, 0, 0, 0x43]).buffer);
		expect(decodeText(v)).toBe('AB');
	});
});
