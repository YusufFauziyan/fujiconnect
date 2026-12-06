import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { FujiPtpIpClient, container, initPacket, parseEvents } from './fuji-ptpip.js';

function ptpString(s: string): Buffer {
	const chars = s.length + 1;
	const buf = Buffer.alloc(1 + chars * 2);
	buf.writeUInt8(chars, 0);
	buf.write(`${s}\0`, 1, 'utf16le');
	return buf;
}

const u32 = (...v: number[]) => Buffer.from(new Uint32Array(v).buffer);

describe('Fuji Wi-Fi packets (libfuji / libpict PTP_IP_USB)', () => {
	it('builds the 82-byte init packet', () => {
		const p = initPacket('FujiConnect');
		expect(p.length).toBe(0x52);
		expect(p.readUInt32LE(4)).toBe(1);
		expect(p.readUInt32LE(8)).toBe(0x8f53e4f2);
		expect(p.subarray(28, 28 + 22).toString('utf16le')).toBe('FujiConnect');
	});

	it('frames USB-style containers and parses events', () => {
		expect(container(1, 0x1002, 1, u32(1)).toString('hex')).toBe(
			'1000000001000210' + '01000000' + '01000000'
		);
		const ev = Buffer.alloc(14);
		ev.writeUInt16LE(2, 0);
		ev.writeUInt16LE(0xdf00, 2);
		ev.writeUInt32LE(6, 4);
		ev.writeUInt16LE(0xd222, 8);
		ev.writeUInt32LE(42, 10);
		expect(parseEvents(ev)).toEqual(
			new Map([
				[0xdf00, 6],
				[0xd222, 42]
			])
		);
	});
});

describe('FujiPtpIpClient', () => {
	it('runs the XApp setup, lists photos, and downloads thumb and object', async () => {
		const thumbBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
		const photoBytes = Buffer.from([0xff, 0xd8, 0x00, 0x01, 0xff, 0xd9]);
		const handle = 0x10000001;
		let openTid = -1;

		const server = net.createServer((socket) => {
			let buf = Buffer.alloc(0);
			const reply = (tid: number, code: number, rc: number, data?: Buffer) => {
				if (data) socket.write(container(2, code, tid, data));
				socket.write(container(3, rc, tid));
			};
			socket.on('data', (chunk) => {
				buf = Buffer.concat([buf, chunk]);
				while (buf.length >= 4) {
					const len = buf.readUInt32LE(0);
					if (buf.length < len) return;
					const pkt = buf.subarray(0, len);
					buf = buf.subarray(len);
					if (len === 0x52) {
						const ack = Buffer.alloc(82);
						ack.writeUInt32LE(82, 0);
						ack.writeUInt32LE(2, 4);
						ack.write('X-T30 III\0', 28, 'utf16le');
						socket.write(ack);
						continue;
					}
					const type = pkt.readUInt16LE(4);
					if (type !== 1) continue; // data phase of SetDevicePropValue
					const code = pkt.readUInt16LE(6);
					const tid = pkt.readUInt32LE(8);
					const p0 = len >= 16 ? pkt.readUInt32LE(12) : 0;
					const p1 = len >= 20 ? pkt.readUInt32LE(16) : 0;
					const p2 = len >= 24 ? pkt.readUInt32LE(20) : 0;
					if (code === 0x1002) openTid = tid;
					if (code === 0x1015 && p0 === 0xd212) {
						const ev = Buffer.alloc(8);
						ev.writeUInt16LE(1, 0);
						ev.writeUInt16LE(0xdf00, 2);
						ev.writeUInt32LE(2, 4);
						reply(tid, code, 0x2001, ev);
					} else if (code === 0x1015 && p0 === 0xdf24) {
						reply(tid, code, 0x2001, u32(0x2000c));
					} else if (code === 0x1015 && p0 === 0xd621) {
						reply(tid, code, 0x2001, u32(1, handle));
					} else if (code === 0x1015) {
						reply(tid, code, 0x2001, u32(0));
					} else if (code === 0x1008) {
						const head = Buffer.alloc(52);
						head.writeUInt32LE(photoBytes.length, 8);
						reply(
							tid,
							code,
							0x2001,
							Buffer.concat([head, ptpString('DSCF0001.JPG'), ptpString('20261206T170000')])
						);
					} else if (code === 0x100a) {
						reply(tid, code, 0x2001, thumbBytes);
					} else if (code === 0x101b) {
						expect(p0).toBe(handle);
						reply(tid, code, 0x2001, photoBytes.subarray(p1, p1 + Math.min(p2, 4)));
					} else {
						reply(tid, code, 0x2001);
					}
				}
			});
		});

		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
		const addr = server.address() as net.AddressInfo;

		const client = new FujiPtpIpClient();
		try {
			await client.connect('127.0.0.1', addr.port);
			expect(client.cameraName).toBe('X-T30 III');
			expect(openTid).toBe(1);

			expect(await client.listPhotos()).toEqual([
				{
					handle,
					name: 'DSCF0001.JPG',
					size: photoBytes.length,
					mime: 'image/jpeg',
					captureDate: '2026-12-06T17:00:00'
				}
			]);
			expect(await client.getThumb(handle)).toEqual(thumbBytes);
			// Served in 4-byte chunks to exercise the GetPartialObject loop.
			expect(await client.getPhoto(handle)).toEqual(photoBytes);
		} finally {
			await client.disconnect();
			server.close();
		}
	});
});

describe('Wi-Fi remote decoding (fuji-cam-wifi-tool encodings, libfuji live view)', () => {
	it('decodes ISO, shutter speed, aperture and exposure compensation', async () => {
		const { decodeExposure } = await import('./fuji-ptpip.js');
		const ev = new Map([
			[0xd02a, 0x80000000 | 800],
			[0xd240, 0x80000000 | 250_000],
			[0x5007, 560],
			[0x5010, 0xfd65] // -667 → -0.7 EV
		]);
		expect(decodeExposure(ev)).toEqual({
			iso: { value: 800, auto: true },
			shutterSpeed: '1/250',
			aperture: 5.6,
			exposureCompensation: -0.7
		});
		expect(decodeExposure(new Map([[0xd240, 2000]])).shutterSpeed).toBe('2');
	});

	it('splits live-view frames by the length in their 18-byte header', async () => {
		const { splitFrames } = await import('./fuji-ptpip.js');
		const frame = (jpeg: number[]) => {
			const b = Buffer.alloc(18 + jpeg.length);
			b.writeUInt32LE(b.length, 0);
			Buffer.from(jpeg).copy(b, 18);
			return b;
		};
		const both = Buffer.concat([frame([0xff, 0xd8, 1]), frame([0xff, 0xd8, 2])]);
		const { frames, rest } = splitFrames(both.subarray(0, both.length - 5));
		expect(frames.map((f) => [...f])).toEqual([[0xff, 0xd8, 1]]);
		expect(rest.length).toBe(16);
	});
});

describe('jpegOrientation (EXIF IFD0 tag 0x0112)', () => {
	it('reads the tag from a big- or little-endian APP1 and defaults to 1', async () => {
		const { jpegOrientation } = await import('./fuji-ptpip.js');
		const jpeg = (le: boolean, value: number) => {
			const tiff = Buffer.alloc(26);
			const w16 = (v: number, o: number) =>
				le ? tiff.writeUInt16LE(v, o) : tiff.writeUInt16BE(v, o);
			const w32 = (v: number, o: number) =>
				le ? tiff.writeUInt32LE(v, o) : tiff.writeUInt32BE(v, o);
			tiff.write(le ? 'II' : 'MM', 0, 'latin1');
			w16(42, 2);
			w32(8, 4);
			w16(1, 8); // one entry
			w16(0x0112, 10);
			w16(3, 12); // SHORT
			w32(1, 14);
			w16(value, 18);
			const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
			const head = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0]);
			head.writeUInt16BE(app1.length + 2, 4);
			return Buffer.concat([head, app1]);
		};
		expect(jpegOrientation(jpeg(false, 6))).toBe(6);
		expect(jpegOrientation(jpeg(true, 8))).toBe(8);
		expect(jpegOrientation(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))).toBe(1);
	});
});
