/** Zoom state of a photo: scale and pan offset (px) of its centre from the container centre. */
export type ZoomView = { s: number; x: number; y: number };

export const ZOOM_MAX = 8;
export const ZOOM_NONE: ZoomView = { s: 1, x: 0, y: 0 };

/** Keeps the zoomed image covering the container where it can (no panning past its edges). */
export function clampPan(v: ZoomView, imgW: number, imgH: number): ZoomView {
	const mx = (imgW * (v.s - 1)) / 2;
	const my = (imgH * (v.s - 1)) / 2;
	// `|| 0` turns -0 into 0 at fit.
	return {
		s: v.s,
		x: Math.min(mx, Math.max(-mx, v.x)) || 0,
		y: Math.min(my, Math.max(-my, v.y)) || 0
	};
}

/** Scales by `factor` around the point (px, py), given relative to the container centre. */
export function zoomAt(
	v: ZoomView,
	factor: number,
	px: number,
	py: number,
	imgW: number,
	imgH: number
): ZoomView {
	const s = Math.min(ZOOM_MAX, Math.max(1, v.s * factor));
	const k = s / v.s;
	return clampPan({ s, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, imgW, imgH);
}
