import { z } from 'zod';

const ipv4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const hostname =
	/^(?=.{1,253}$)([a-z\d]([a-z\d-]{0,61}[a-z\d])?)(\.[a-z\d]([a-z\d-]{0,61}[a-z\d])?)*$/i;

/** Camera address as typed by the user: an IPv4 address or a local hostname, nothing else. */
export const cameraHostSchema = z
	.string()
	.trim()
	.min(1, 'Enter the camera’s IP address.')
	.refine(
		(v) => ipv4.test(v) || hostname.test(v),
		'Enter a valid IPv4 address or hostname, e.g. 192.168.0.1.'
	);
