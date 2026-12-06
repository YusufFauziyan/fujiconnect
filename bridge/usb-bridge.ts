/**
 * FujiConnect USB bridge: lets the web app list and import photos from a camera on a USB cable.
 *
 * Browsers cannot talk to a camera over USB/PTP, so this small local program does it with
 * gphoto2 (libgphoto2, https://github.com/gphoto/gphoto2) and serves the result over HTTP.
 *
 * - Listens on 127.0.0.1 only and answers only localhost pages (CORS + Host check), so no other
 *   website or device can read the camera.
 * - Photos are cached in a temporary folder that is deleted on exit. Nothing is uploaded.
 * - macOS: the system service ptpcamerad grabs every camera; it is stopped before gphoto2 opens
 *   the camera (macOS restarts it on demand, nothing is changed permanently).
 * - Thumbnails and photos come through one long-lived `gphoto2 --shell` session (see
 *   gphoto-shell.ts), which is much faster than a new gphoto2 process per photo. It is closed
 *   after a few minutes without requests so other apps can use the camera again.
 *
 * Run: `pnpm bridge` (needs `brew install gphoto2`). Camera: USB "card reader"/file mode.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { connect } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { parseList, type BridgePhoto } from './gphoto-list.ts';
import { GphotoShell, shellError } from './gphoto-shell.ts';
import { FUJI_CMD_PORT, FUJI_PTP_IP, FujiPtpIpClient } from './fuji-ptpip.ts';

const PORT = Number(process.env.FUJICONNECT_BRIDGE_PORT ?? 5180);
const HOST = '127.0.0.1';
const ALLOWED_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
/** Thumbnails fetched together for what is on screen. */
const THUMB_BATCH = 24;
/** Background prefetch batch: small, so a tap on a photo never waits long behind it. */
const PREFETCH_BATCH = 6;
const SHELL_IDLE_MS = 3 * 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- gphoto2, one call at a time ----------

let queue: Promise<unknown> = Promise.resolve();

function run(cmd: string, args: string[], cwd?: string) {
	return new Promise<{ code: number; out: string }>((resolve) => {
		const p = spawn(cmd, args, { cwd });
		let out = '';
		p.stdout.on('data', (d: Buffer) => (out += d.toString()));
		p.stderr.on('data', (d: Buffer) => (out += d.toString()));
		p.on('error', (e) => resolve({ code: -1, out: String(e) }));
		p.on('close', (code) => resolve({ code: code ?? -1, out }));
	});
}

/** Runs `job` with exclusive use of the camera (it allows one session at a time). */
function camera<T>(job: () => Promise<T>): Promise<T> {
	const next = queue.then(job);
	queue = next.catch(() => {});
	return next;
}

async function freeCamera() {
	if (process.platform === 'darwin') {
		await run('killall', ['-9', 'ptpcamerad']);
		await sleep(400);
	}
}

/** True for errors that a USB reset and a retry can fix. */
const recoverable = (msg: string) =>
	/Could not claim|PTP I\/O Error|I\/O problem|did not answer|shell exited|did not start/i.test(
		msg
	);

/** A session left open (e.g. a transfer interrupted mid-way) needs a USB reset before retrying. */
async function recover(msg: string, attempt: number) {
	shell.close();
	if (/PTP I\/O Error|I\/O problem|did not answer/i.test(msg)) {
		console.warn('[bridge] camera stopped answering, resetting the USB port');
		await run('gphoto2', ['--reset']);
		await sleep(1500);
	}
	await sleep(600 * attempt);
}

/** One-shot gphoto2 command (summary, file list). Closes the shell first: one session only. */
function gphoto(args: string[], cwd?: string): Promise<string> {
	return camera(async () => {
		let last = '';
		for (let attempt = 1; attempt <= 4; attempt++) {
			shell.close();
			await freeCamera();
			const { code, out } = await run('gphoto2', args, cwd);
			if (code === 0) return out;
			last = out.trim();
			if (/ENOENT/.test(last)) throw new Error('gphoto2 is not installed (brew install gphoto2).');
			await recover(last, attempt);
		}
		// gphoto2 prints "*** Error ***" banners around the actual message.
		const msg = last
			.split('\n')
			.map((l) => l.trim())
			.find((l) => l && !l.startsWith('***') && !l.startsWith('For debugging'));
		throw new Error(msg ?? last);
	});
}

let idleTimer: ReturnType<typeof setTimeout> | undefined;

/** Runs shell lines in `folder` with downloads saved to `localDir`, retrying recoverable errors. */
function inShell(folder: string, localDir: string, lines: string[]): Promise<string> {
	return camera(async () => {
		clearTimeout(idleTimer);
		try {
			for (let attempt = 1; ; attempt++) {
				let out: string;
				try {
					out = await shell.run(folder, localDir, lines);
				} catch (e) {
					out = `*** Error (0: '${e instanceof Error ? e.message : String(e)}') ***`;
				}
				const err = shellError(out);
				if (!err || !recoverable(err)) return out;
				if (attempt >= 4) throw new Error(err);
				await recover(err, attempt);
			}
		} finally {
			// Give the camera back to the system (and other apps) when nobody is browsing.
			idleTimer = setTimeout(() => void camera(async () => shell.close()), SHELL_IDLE_MS);
		}
	});
}

// ---------- camera state ----------

const cacheDir = await mkdtemp(join(tmpdir(), 'fujiconnect-bridge-'));
const markerDir = join(cacheDir, '.shell');
await mkdir(markerDir, { recursive: true });
const shell = new GphotoShell(markerDir, freeCamera);
const wifi = new FujiPtpIpClient((msg) => console.log(`[wifi] ${msg}`));
let photos: BridgePhoto[] = [];
let byId = new Map<string, BridgePhoto>();
let summary: { model: string; version?: string; serial?: string } | null = null;
let prefetching = false;

async function detect() {
	if (wifi.connected) return true;
	const { out } = await run('gphoto2', ['--auto-detect']);
	if (/ENOENT/.test(out)) throw new Error('gphoto2 is not installed. Run: brew install gphoto2');
	// An iPhone on USB (e.g. for tethering) shows up as a PTP camera; it is not a camera here.
	return out.split('\n').some((line) => /usb:/.test(line) && !/Apple|iPhone|iPad/i.test(line));
}

async function loadSummary() {
	if (wifi.connected) {
		summary = { model: wifi.cameraName };
		return;
	}
	const out = await gphoto(['--summary']);
	const model = /^Model:\s*(.+)$/m.exec(out)?.[1]?.trim() ?? 'Camera';
	const version = /^\s*Version:\s*(.+)$/m.exec(out)?.[1]?.trim();
	const serial = /^\s*Serial Number:\s*(.+)$/m.exec(out)?.[1]?.trim();
	const manufacturer = /^Manufacturer:\s*(.+)$/m.exec(out)?.[1]?.trim();
	summary = { model: manufacturer ? `${manufacturer} ${model}` : model, version, serial };
}

async function loadPhotos() {
	if (wifi.connected) {
		const list = await wifi.listPhotos();
		photos = list.map((p) => ({
			id: `wifi/${p.handle.toString(16)}/${p.name}`,
			folder: 'wifi',
			index: p.handle,
			name: p.name,
			size: p.size,
			mime: p.mime,
			mtime: p.captureDate ? Math.floor(new Date(p.captureDate).getTime() / 1000) : 0
		}));
	} else {
		photos = parseList(await gphoto(['--list-files']));
	}
	byId = new Map(photos.map((p) => [p.id, p]));
	void prefetchThumbs();
}

const thumbPath = (p: BridgePhoto) =>
	join(cacheDir, 'thumbs', basename(p.folder), `thumb_${p.name.replace(/\.[^.]+$/, '')}.jpg`);

/** User-facing requests (photos, on-screen thumbnails) run before background prefetch batches. */
let userJobs = 0;

/** Fetches missing thumbnails of photos in one folder; per-photo errors are only logged. */
async function fetchThumbs(batch: BridgePhoto[]) {
	const missing = [];
	for (const p of batch) if (!(await exists(thumbPath(p)))) missing.push(p);
	if (!missing.length) return;
	const dir = join(cacheDir, 'thumbs', basename(missing[0].folder));
	await mkdir(dir, { recursive: true });
	if (wifi.connected) {
		if (wifi.remoteActive) return;
		for (const p of missing) {
			try {
				await writeFile(thumbPath(p), await wifi.getThumb(p.index));
				await rotateUpright(p, thumbPath(p));
			} catch (e) {
				console.warn(`[bridge] Wi-Fi thumbnail ${p.name}: ${String(e)}`);
			}
		}
		return;
	}
	const out = await inShell(
		missing[0].folder,
		dir,
		missing.map((p) => `get-thumbnail ${p.name}`)
	);
	const err = shellError(out);
	if (err) console.warn(`[bridge] thumbnails in ${missing[0].folder}: ${err}`);
}

/** Every thumbnail, newest first, in small batches so user requests can slip in between. */
async function prefetchThumbs() {
	if (prefetching) return;
	prefetching = true;
	try {
		const order = [...photos].sort((a, b) => b.mtime - a.mtime);
		for (let i = 0; i < order.length; i += PREFETCH_BATCH) {
			while (userJobs > 0) await sleep(150);
			if (wifi.remoteActive) break; // photo objects are not reachable in remote mode
			const batch = order.slice(i, i + PREFETCH_BATCH);
			for (const folder of new Set(batch.map((p) => p.folder)))
				await fetchThumbs(batch.filter((p) => p.folder === folder)).catch((e: unknown) =>
					console.warn(`[bridge] thumbnails: ${String(e)}`)
				);
		}
	} finally {
		prefetching = false;
	}
}

const onDemand = new Map<string, Promise<void>>();

/** Thumbnails of the photos next to one on screen, ahead of the background prefetch. */
function thumbsAround(photo: BridgePhoto) {
	const lo = Math.floor((photo.index - 1) / THUMB_BATCH) * THUMB_BATCH + 1;
	const key = wifi.connected ? photo.id : `${photo.folder}:${lo}`;
	let job = onDemand.get(key);
	if (!job) {
		userJobs++;
		// Over Wi-Fi each thumbnail is two round trips: fetch just the one on screen.
		const batch = wifi.connected
			? [photo]
			: photos.filter(
					(p) => p.folder === photo.folder && p.index >= lo && p.index < lo + THUMB_BATCH
				);
		job = fetchThumbs(batch)
			.catch((e: unknown) => console.warn(`[bridge] thumbnails ${key}: ${String(e)}`))
			.finally(() => {
				userJobs--;
				onDemand.delete(key);
			});
		onDemand.set(key, job);
	}
	return job;
}

async function downloadOriginal(photo: BridgePhoto) {
	userJobs++;
	try {
		// A fresh folder per download: the shell would stop and ask before overwriting a file.
		await mkdir(join(cacheDir, 'files'), { recursive: true });
		const dir = await mkdtemp(join(cacheDir, 'files', 'dl-'));
		const dest = join(dir, photo.name);
		if (wifi.connected) {
			await writeFile(dest, await wifi.getPhoto(photo.index));
			return dest;
		}
		const out = await inShell(photo.folder, dir, [`get ${photo.name}`]);
		const err = shellError(out);
		if (err) throw new Error(err);
		return dest;
	} finally {
		userJobs--;
	}
}

/** Clockwise turn for EXIF orientations 3, 6 and 8 (mirrored ones are not produced by cameras). */
const TURN: Record<number, string> = { 3: '180', 6: '90', 8: '270' };
const orientations = new Map<string, Promise<number>>();

/**
 * Turns a Wi-Fi thumbnail or resized copy upright: the camera sends both as shot, without an
 * orientation tag, so portrait photos would show sideways. macOS `sips` only.
 */
async function rotateUpright(photo: BridgePhoto, file: string) {
	if (process.platform !== 'darwin') return;
	let job = orientations.get(photo.id);
	if (!job) {
		job = wifi.getOrientation(photo.index);
		orientations.set(photo.id, job);
		job.catch(() => orientations.delete(photo.id));
	}
	const turn = TURN[await job.catch(() => 1)];
	if (turn) await run('sips', ['-r', turn, file]);
}

/** Re-encodes a JPEG with macOS `sips` (keeps EXIF and orientation). False elsewhere or on failure. */
async function sips(src: string, out: string, maxSide: number, quality: number) {
	if (process.platform !== 'darwin') return false;
	const r = await run('sips', [
		'-Z',
		String(maxSide),
		'-s',
		'format',
		'jpeg',
		'-s',
		'formatOptions',
		String(quality),
		src,
		'--out',
		out
	]);
	return r.code === 0;
}

/**
 * Smaller copies of a photo, cached for the session:
 * - `preview`: longest side 2048 px, for the viewer (~200–400 KB, fast).
 * - `compressed`: for Import / Download. JPEG size depends on the scene (a night shot is far
 *   smaller than a detailed day shot at the same settings), so it steps down from full
 *   resolution until the file is at most 4 MB; that lands most photos at about 2–4 MB.
 * Where `sips` is missing (not macOS) the original is returned.
 */
const COMPRESSED_MAX = 4 * 1024 * 1024;
const COMPRESSED_STEPS: [maxSide: number, quality: number][] = [
	[6240, 85],
	[5000, 85],
	[4096, 85],
	[4096, 75]
];
const smaller = new Map<string, Promise<string>>();

function smallerCopy(photo: BridgePhoto, kind: 'preview' | 'compressed'): Promise<string> {
	const key = `${kind}:${photo.id}`;
	let job = smaller.get(key);
	if (!job) {
		job = (async () => {
			const dir = join(cacheDir, kind, basename(photo.folder));
			await mkdir(dir, { recursive: true });
			const out = join(dir, `${photo.name}.jpg`);
			if (wifi.connected && kind === 'preview') {
				// Over Wi-Fi the original takes 10+ s; the camera's own resized copy about 1 s.
				userJobs++;
				try {
					await writeFile(out, await wifi.getResized(photo.index));
					await rotateUpright(photo, out);
				} finally {
					userJobs--;
				}
				return out;
			}
			const original = await downloadOriginal(photo);
			const steps: [number, number][] = kind === 'preview' ? [[2048, 80]] : COMPRESSED_STEPS;
			let ok = false;
			for (const [side, q] of steps) {
				ok = await sips(original, out, side, q);
				if (!ok || (await stat(out)).size <= COMPRESSED_MAX) break;
			}
			if (!ok) return original;
			await rm(dirname(original), { recursive: true, force: true });
			return out;
		})();
		smaller.set(key, job);
		job.catch(() => smaller.delete(key));
	}
	return job;
}

async function exists(path: string) {
	try {
		await stat(path);
		return true;
	} catch {
		return false;
	}
}

// ---------- HTTP ----------

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json') {
	res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
	res.end(type === 'application/json' ? JSON.stringify(body) : (body as Buffer));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
	return new Promise((resolve, reject) => {
		let raw = '';
		req.on('data', (chunk: Buffer) => {
			raw += chunk.toString();
			if (raw.length > 16_384) reject(new Error('Request body too large'));
		});
		req.on('end', () => {
			try {
				resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
			} catch {
				reject(new Error('Invalid JSON body'));
			}
		});
		req.on('error', reject);
	});
}

/** SSID of the camera network this bridge joined; forgotten again on /wifi/leave. */
let joinedSsid: string | null = null;
/** The Wi-Fi connect in flight, shared by concurrent /wifi/connect requests. */
let wifiConnecting: Promise<void> | null = null;

async function waitForPort(host: string, port: number, timeoutMs: number) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const ok = await new Promise<boolean>((resolve) => {
			const s = connect({ host, port, timeout: 1500 });
			const done = (v: boolean) => {
				s.destroy();
				resolve(v);
			};
			s.once('connect', () => done(true));
			s.once('timeout', () => done(false));
			s.once('error', () => done(false));
		});
		if (ok) return true;
		await sleep(1000);
	}
	return false;
}

async function macWifiDevice(): Promise<string> {
	const { out } = await run('networksetup', ['-listallhardwareports']);
	const m = /Hardware Port:\s*(?:Wi-Fi|AirPort)\s*\nDevice:\s*(\S+)/i.exec(out);
	return m?.[1] ?? 'en0';
}

function resetCameraCache() {
	summary = null;
	photos = [];
	byId = new Map();
	smaller.clear();
}

async function handle(req: IncomingMessage, res: ServerResponse) {
	// Only pages on this machine may call the bridge; the Host check blocks DNS rebinding.
	const origin = req.headers.origin;
	const host = req.headers.host ?? '';
	if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return send(res, 403, { error: 'Bad host' });
	if (origin) {
		if (!ALLOWED_ORIGIN.test(origin)) return send(res, 403, { error: 'Origin not allowed' });
		res.setHeader('Access-Control-Allow-Origin', origin);
		res.setHeader('Vary', 'Origin');
	}
	if (req.method === 'OPTIONS') {
		res.writeHead(204, {
			'Access-Control-Allow-Methods': 'GET, POST',
			'Access-Control-Allow-Headers': 'Content-Type',
			'Access-Control-Allow-Private-Network': 'true'
		});
		return res.end();
	}

	const url = new URL(req.url ?? '/', `http://${host}`);
	try {
		if (req.method === 'POST') {
			if (url.pathname === '/wifi/join') {
				if (process.platform !== 'darwin') {
					return send(res, 400, { error: 'Auto-joining Wi-Fi is only supported on macOS.' });
				}
				const body = await readJsonBody(req);
				const ssid = typeof body.ssid === 'string' ? body.ssid.trim() : '';
				const password = typeof body.password === 'string' ? body.password : '';
				// Only camera networks (libfuji libfuji.json ssidPattern "FUJIFILM-.*").
				if (!/^FUJIFILM-/.test(ssid)) {
					return send(res, 400, { error: 'Only a camera network (FUJIFILM-…) can be joined.' });
				}
				const dev = await macWifiDevice();
				const args = password
					? ['-setairportnetwork', dev, ssid, password]
					: ['-setairportnetwork', dev, ssid];
				const r = await run('networksetup', args);
				if (r.code !== 0 || /Failed to join|Error/i.test(r.out)) {
					return send(res, 502, { error: r.out.trim() || `Could not join ${ssid}.` });
				}
				// The camera hands out an address over DHCP; wait until it answers.
				if (!(await waitForPort(FUJI_PTP_IP, FUJI_CMD_PORT, 20_000))) {
					return send(res, 504, { error: `Joined ${ssid}, but the camera does not answer.` });
				}
				joinedSsid = ssid;
				return send(res, 200, { ok: true, ssid });
			}
			if (url.pathname === '/wifi/leave') {
				await wifi.disconnect();
				resetCameraCache();
				if (process.platform === 'darwin') {
					const dev = await macWifiDevice();
					// Forget the camera network so macOS does not rejoin it, then let it pick home Wi-Fi.
					if (joinedSsid)
						await run('networksetup', ['-removepreferredwirelessnetwork', dev, joinedSsid]);
					joinedSsid = null;
					await run('networksetup', ['-setairportpower', dev, 'off']);
					await run('networksetup', ['-setairportpower', dev, 'on']);
				}
				return send(res, 200, { ok: true });
			}
			if (url.pathname === '/wifi/connect') {
				const body = await readJsonBody(req);
				const targetHost =
					typeof body.host === 'string' && body.host.trim() ? body.host.trim() : FUJI_PTP_IP;
				const port = typeof body.port === 'number' ? body.port : undefined;
				// Same name as the Bluetooth pairing; 26 printable ASCII characters at most.
				const name =
					typeof body.name === 'string' && /^[\x20-\x7e]{1,26}$/.test(body.name)
						? body.name
						: undefined;
				// One connect at a time: a second one would tear down the first one's socket.
				if (!wifiConnecting) {
					shell.close();
					resetCameraCache();
					console.log(`[wifi] connecting as ${name ?? 'FujiConnect'}`);
					wifiConnecting = wifi.connect(targetHost, port, name).finally(() => {
						wifiConnecting = null;
					});
				}
				await wifiConnecting;
				summary = { model: wifi.cameraName };
				return send(res, 200, { connected: true, camera: summary });
			}
			// Remote shooting over the Wi-Fi session (see fuji-ptpip.ts for sources).
			if (url.pathname.startsWith('/wifi/') && url.pathname !== '/wifi/join') {
				const body = await readJsonBody(req);
				if (url.pathname === '/wifi/remote') {
					if (!wifi.connected) return send(res, 409, { error: 'No Wi-Fi session.' });
					await (body.on === true ? wifi.startRemote() : wifi.stopRemote());
					return send(res, 200, { remote: wifi.remoteActive });
				}
				if (url.pathname === '/wifi/capture') {
					await wifi.capture();
					return send(res, 200, { ok: true });
				}
				if (url.pathname === '/wifi/step') {
					const what = body.what;
					if (what !== 'shutterSpeed' && what !== 'aperture' && what !== 'exposureCompensation')
						return send(res, 400, { error: 'Unknown setting.' });
					await wifi.step(what, body.up === true);
					return send(res, 200, await wifi.exposure());
				}
				if (url.pathname === '/wifi/iso') {
					const value = body.value;
					if (typeof value !== 'number' || !Number.isInteger(value) || value < 50 || value > 51200)
						return send(res, 400, { error: 'ISO must be a whole number from 50 to 51200.' });
					await wifi.setIso(value);
					return send(res, 200, await wifi.exposure());
				}
			}
			if (url.pathname === '/wifi/disconnect') {
				await wifi.disconnect();
				resetCameraCache();
				return send(res, 200, { ok: true });
			}
			return send(res, 404, { error: 'Not found' });
		}
		if (req.method !== 'GET') return send(res, 405, { error: 'GET or POST only' });
		if (url.pathname === '/status') {
			const connected = await detect();
			if (!connected) {
				summary = null;
				photos = [];
				byId = new Map();
			} else if (!summary) await loadSummary();
			return send(res, 200, {
				bridge: 1,
				connected,
				transport: wifi.connected ? 'wifi' : 'usb',
				camera: summary
			});
		}
		if (url.pathname === '/wifi/exposure') {
			if (!wifi.connected) return send(res, 409, { error: 'No Wi-Fi session.' });
			return send(res, 200, { remote: wifi.remoteActive, ...(await wifi.exposure()) });
		}
		if (url.pathname === '/wifi/liveview') {
			// MJPEG: every new frame from port 55742 as one part, so a plain <img> can show it.
			if (!wifi.remoteActive) return send(res, 409, { error: 'Remote mode is off.' });
			res.writeHead(200, {
				'Content-Type': 'multipart/x-mixed-replace; boundary=frame',
				'Cache-Control': 'no-store'
			});
			const write = (jpeg: Buffer) =>
				res.write(
					Buffer.concat([
						Buffer.from(
							`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`
						),
						jpeg,
						Buffer.from('\r\n')
					])
				);
			if (wifi.lastFrame) write(wifi.lastFrame);
			const off = wifi.onFrame(write);
			req.on('close', off);
			return;
		}
		if (wifi.remoteActive && (url.pathname === '/photos' || url.pathname === '/thumb'))
			return send(res, 409, { error: 'Remote mode is on. Stop it to browse photos.' });
		if (url.pathname === '/photos') {
			await loadPhotos();
			return send(res, 200, { photos });
		}
		const photo = byId.get(url.searchParams.get('id') ?? '');
		if (url.pathname === '/thumb') {
			if (!photo) return send(res, 404, { error: 'Unknown photo' });
			const path = thumbPath(photo);
			// Not fetched yet: get this part of the card first. Bounded wait, because browsers allow
			// ~6 connections per host and long polls would block imports.
			if (!(await exists(path))) await Promise.race([thumbsAround(photo), sleep(8000)]);
			if (!(await exists(path))) return send(res, 404, { error: 'Thumbnail not ready' });
			return send(res, 200, await readFile(path), 'image/jpeg');
		}
		if (url.pathname === '/file') {
			if (!photo) return send(res, 404, { error: 'Unknown photo' });
			const path = await downloadOriginal(photo);
			const data = await readFile(path);
			await rm(dirname(path), { recursive: true, force: true });
			return send(res, 200, data, photo.mime);
		}
		if (url.pathname === '/preview') {
			if (!photo) return send(res, 404, { error: 'Unknown photo' });
			return send(res, 200, await readFile(await smallerCopy(photo, 'preview')), 'image/jpeg');
		}
		if (url.pathname === '/compressed') {
			if (!photo) return send(res, 404, { error: 'Unknown photo' });
			return send(res, 200, await readFile(await smallerCopy(photo, 'compressed')), 'image/jpeg');
		}
		return send(res, 404, { error: 'Not found' });
	} catch (e) {
		return send(res, 502, { error: e instanceof Error ? e.message : String(e) });
	}
}

const server = createServer((req, res) => void handle(req, res));
server.listen(PORT, HOST, () => {
	console.log(`FujiConnect USB bridge on http://${HOST}:${PORT} (cache: ${cacheDir})`);
	console.log('Connect the camera with USB in card-reader / file mode. Ctrl+C to stop.');
});

async function shutdown() {
	server.close();
	shell.close();
	await wifi.disconnect();
	await rm(cacheDir, { recursive: true, force: true });
	process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
