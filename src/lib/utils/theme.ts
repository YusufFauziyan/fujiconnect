import { tick } from 'svelte';

/** Runs a change inside a view transition so the screen crossfades (theme switch, grid zoom). */
export function withCrossfade(change: () => void) {
	const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
	if (!document.startViewTransition || reduce) return change();
	const root = document.documentElement;
	root.classList.add('theme-vt');
	const vt = document.startViewTransition(async () => {
		change();
		await tick();
	});
	void vt.finished.finally(() => root.classList.remove('theme-vt'));
}
