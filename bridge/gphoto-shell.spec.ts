import { describe, expect, it } from 'vitest';
import { batchOutput, shellError } from './gphoto-shell.ts';

const marker = '/tmp/fc/.shell';
// Shape of real `gphoto2 --shell` output (X-T30 III), including the readline echo.
const ok = `get DSCF9004.JPG                \b\b\b\b\nget DSCF9004.JPG\nSaving file as DSCF9004.JPG\ngphoto2: {/tmp/fc/dl-1} /store_10000001/DCIM/114_FUJI> lcd ${marker}\nLocal directory now '${marker}'.\ngphoto2: {...} /store_10000001/DCIM/114_FUJI> `;

describe('gphoto2 shell output', () => {
	it('waits for the end marker of the batch', () => {
		expect(batchOutput('Saving file as DSCF9004.JPG\n', marker)).toBeNull();
		expect(batchOutput(ok, marker)).toContain('Saving file as DSCF9004.JPG');
		expect(batchOutput(ok, marker)).not.toContain('Local directory now');
	});

	it('extracts the gphoto2 error message', () => {
		expect(shellError(ok)).toBeNull();
		expect(
			shellError(
				"An error occurred in the io-library ('Could not claim the USB device'): ...\n*** Error (-53: 'Could not claim the USB device') ***"
			)
		).toBe('Could not claim the USB device');
	});
});
