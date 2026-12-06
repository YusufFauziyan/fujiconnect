export type BridgePhoto = {
	/** `${folder}/${name}`, unique on the card. */
	id: string;
	folder: string;
	/**
	 * 1-based position within its folder, as `--folder X --get-file N` expects. The `#N` that
	 * --list-files prints runs across all folders, so it is not used directly.
	 */
	index: number;
	name: string;
	size: number;
	width?: number;
	height?: number;
	mime: string;
	/** Seconds since epoch, as reported by the camera. */
	mtime: number;
};

/** Parses `gphoto2 --list-files` output, e.g. `#1  DSCF8599.JPG  rd 13639 KB 6240x4160 image/jpeg 1795310272`. */
export function parseList(out: string): BridgePhoto[] {
	const list: BridgePhoto[] = [];
	let folder = '';
	let inFolder = 0;
	for (const line of out.split('\n')) {
		const f = /^There (?:are \d+ files|is \d+ file|is no file) in folder '(.+)'\./.exec(line);
		if (f) {
			folder = f[1];
			inFolder = 0;
			continue;
		}
		const m = /^#(\d+)\s+(\S+)\s+\S+\s+(\d+) KB(?:\s+(\d+)x(\d+))?\s+(\S+\/\S+)\s+(\d+)/.exec(line);
		if (m && folder) {
			list.push({
				id: `${folder}/${m[2]}`,
				folder,
				index: ++inFolder,
				name: m[2],
				size: Number(m[3]) * 1024,
				width: m[4] ? Number(m[4]) : undefined,
				height: m[5] ? Number(m[5]) : undefined,
				mime: m[6],
				mtime: Number(m[7])
			});
		}
	}
	return list;
}
