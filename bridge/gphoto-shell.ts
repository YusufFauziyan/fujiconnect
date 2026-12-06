/**
 * One long-lived `gphoto2 --shell` session. Every one-shot gphoto2 call opens a new PTP session
 * and re-reads the folder (about 2.5 s on a card with ~1,000 photos); inside the shell the
 * camera stays open, so a 7 MB JPEG arrives in a few hundred milliseconds.
 *
 * Commands are written to stdin. The shell prints no reliable end-of-command marker when it is
 * not on a terminal, so each batch ends with `lcd <markerDir>`, whose reply
 * "Local directory now '<markerDir>'." tells us the batch is done.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

/** Output of the batch, or null while its end marker has not arrived yet. */
export function batchOutput(buffer: string, markerDir: string): string | null {
	const done = `Local directory now '${markerDir}'.`;
	const at = buffer.indexOf(done);
	return at < 0 ? null : buffer.slice(0, at);
}

/** The first "*** Error (...: 'message') ***" in the output, if any. */
export function shellError(out: string): string | null {
	const m = /\*\*\* Error \(-?\d+: '([^']*)'\) \*\*\*/.exec(out);
	return m ? m[1] : null;
}

export class GphotoShell {
	private proc: ChildProcessWithoutNullStreams | null = null;
	private buffer = '';
	private folder = '';
	private wake: (() => void) | null = null;

	private markerDir: string;
	private beforeOpen: () => Promise<void>;

	/** `markerDir` must exist and must never be used as a download folder. */
	constructor(markerDir: string, beforeOpen: () => Promise<void>) {
		this.markerDir = markerDir;
		this.beforeOpen = beforeOpen;
	}

	get open() {
		return this.proc !== null;
	}

	private async start() {
		await this.beforeOpen();
		const proc = spawn('gphoto2', ['--shell'], { cwd: this.markerDir });
		const onData = (d: Buffer) => {
			this.buffer += d.toString();
			this.wake?.();
		};
		proc.stdout.on('data', onData);
		proc.stderr.on('data', onData);
		proc.on('exit', () => {
			if (this.proc === proc) this.proc = null;
			this.folder = '';
			this.wake?.();
		});
		proc.on('error', () => {
			if (this.proc === proc) this.proc = null;
			this.wake?.();
		});
		this.proc = proc;
	}

	/**
	 * Runs shell lines (e.g. `get DSCF0001.JPG`) with the camera folder and local folder set first.
	 * Resolves with the combined output; the caller checks it for errors.
	 */
	async run(folder: string, localDir: string, lines: string[], timeoutMs = 60_000) {
		if (!this.proc) await this.start();
		const proc = this.proc;
		if (!proc) throw new Error('gphoto2 shell did not start');
		const cmds = [...(folder !== this.folder ? [`cd ${folder}`] : []), `lcd ${localDir}`, ...lines];
		this.buffer = '';
		proc.stdin.write(`${cmds.join('\n')}\nlcd ${this.markerDir}\n`);
		this.folder = folder;
		const deadline = Date.now() + timeoutMs;
		for (;;) {
			const out = batchOutput(this.buffer, this.markerDir);
			if (out !== null) {
				// A failed `cd` leaves the shell elsewhere; make the next batch cd again.
				if (shellError(out)) this.folder = '';
				return out;
			}
			if (this.proc !== proc) throw new Error('gphoto2 shell exited');
			if (Date.now() > deadline) {
				this.close();
				throw new Error('Camera did not answer in time');
			}
			await new Promise<void>((r) => {
				this.wake = r;
				setTimeout(r, 250);
			});
			this.wake = null;
		}
	}

	close() {
		this.proc?.kill('SIGKILL');
		this.proc = null;
		this.folder = '';
	}
}
