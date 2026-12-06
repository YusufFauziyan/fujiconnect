/** Save a blob as a file via a temporary link (works in Safari, Chrome, Firefox). */
export function downloadBlob(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** True when the system share sheet can take files (iPhone: "Save Image" to Photos). */
export function canShareFiles(files: File[]) {
	try {
		return typeof navigator.canShare === 'function' && navigator.canShare({ files });
	} catch {
		return false;
	}
}
