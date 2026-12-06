/** Standard exposure scales (1/3-stop), used by the remote UI's steppers. */

export const ISO_VALUES: (number | 'AUTO')[] = [
	'AUTO',
	125,
	160,
	200,
	250,
	320,
	400,
	500,
	640,
	800,
	1000,
	1250,
	1600,
	2000,
	2500,
	3200,
	4000,
	5000,
	6400,
	8000,
	10000,
	12800
];

export const SHUTTER_SPEEDS = [
	'1/4000',
	'1/3200',
	'1/2500',
	'1/2000',
	'1/1600',
	'1/1250',
	'1/1000',
	'1/800',
	'1/640',
	'1/500',
	'1/400',
	'1/320',
	'1/250',
	'1/200',
	'1/160',
	'1/125',
	'1/100',
	'1/80',
	'1/60',
	'1/50',
	'1/40',
	'1/30',
	'1/25',
	'1/20',
	'1/15',
	'1/13',
	'1/10',
	'1/8',
	'1/6',
	'1/5',
	'1/4',
	'0.3"',
	'0.4"',
	'0.5"',
	'0.6"',
	'0.8"',
	'1"',
	'2"',
	'4"',
	'8"',
	'15"',
	'30"'
];

export const APERTURES = [
	1.4, 1.6, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.4, 7.1, 8, 9, 10, 11, 13, 14, 16
];

export const EV_VALUES = Array.from({ length: 31 }, (_, i) => Math.round(((i - 15) / 3) * 10) / 10);

/** Move `steps` positions along `scale` from `current`, clamped to the ends. */
export function stepValue<T>(scale: readonly T[], current: T, steps: number): T {
	const i = scale.indexOf(current);
	const from = i === -1 ? 0 : i;
	return scale[Math.min(scale.length - 1, Math.max(0, from + steps))];
}

export function formatEv(ev: number): string {
	if (ev === 0) return '±0';
	return `${ev > 0 ? '+' : '−'}${Math.abs(ev).toFixed(1)}`;
}
