import { describe, expect, it } from 'vitest';
import { clampPan, zoomAt, ZOOM_MAX, ZOOM_NONE } from './zoom.js';

describe('zoom', () => {
	it('keeps the pinched point under the fingers', () => {
		// Zoom 2× at 100 px right of centre: that image point must stay at +100 px.
		const v = zoomAt(ZOOM_NONE, 2, 100, 0, 400, 300);
		expect(v).toEqual({ s: 2, x: -100, y: 0 });
		const imagePoint = 100 / 1; // image x under the finger before zooming
		expect(v.x + imagePoint * v.s).toBe(100);
	});

	it('never goes below fit or above the maximum, and resets pan at fit', () => {
		expect(zoomAt(ZOOM_NONE, 0.5, 0, 0, 400, 300)).toEqual(ZOOM_NONE);
		expect(zoomAt({ s: 6, x: 0, y: 0 }, 4, 0, 0, 400, 300).s).toBe(ZOOM_MAX);
		expect(zoomAt({ s: 2, x: 150, y: -80 }, 0.4, 0, 0, 400, 300)).toEqual(ZOOM_NONE);
	});

	it('clamps panning to the image edges', () => {
		expect(clampPan({ s: 2, x: 999, y: -999 }, 400, 300)).toEqual({ s: 2, x: 200, y: -150 });
	});
});
