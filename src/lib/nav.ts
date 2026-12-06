import type { Component } from 'svelte';
import type { RouteId } from '$app/types';
import House from '@lucide/svelte/icons/house';
import Wifi from '@lucide/svelte/icons/wifi';
import Aperture from '@lucide/svelte/icons/aperture';
import ArrowDownToLine from '@lucide/svelte/icons/arrow-down-to-line';
import Images from '@lucide/svelte/icons/images';
import Activity from '@lucide/svelte/icons/activity';
import BookOpen from '@lucide/svelte/icons/book-open';
import Settings from '@lucide/svelte/icons/settings';

/** Routes without parameters, so `resolve(route)` needs no params. */
export type StaticRoute = Exclude<RouteId, `${string}[${string}`>;

export type NavItem = {
	/** Route ID for `resolve()`; app pages live in the `(app)` group. */
	route: StaticRoute;
	label: string;
	icon: Component;
	/** Shown in the mobile bottom bar; the rest live under "More". */
	primary?: boolean;
};

export type NavSection = { label: string; items: NavItem[] };

export const navSections: NavSection[] = [
	{
		label: 'Camera',
		items: [
			{ route: '/(app)/dashboard', label: 'Home', icon: House, primary: true },
			{ route: '/(app)/connect', label: 'Connect', icon: Wifi, primary: true },
			{ route: '/(app)/remote', label: 'Remote', icon: Aperture, primary: true }
		]
	},
	{
		label: 'Photos',
		items: [
			{ route: '/(app)/transfer', label: 'Transfer', icon: ArrowDownToLine },
			{ route: '/(app)/library', label: 'Library', icon: Images, primary: true }
		]
	},
	{
		label: 'System',
		items: [
			{ route: '/(app)/diagnostics', label: 'Diagnostics', icon: Activity },
			{ route: '/(app)/docs', label: 'Documentation', icon: BookOpen },
			{ route: '/(app)/settings', label: 'Settings', icon: Settings }
		]
	}
];

export const navItems = navSections.flatMap((s) => s.items);

/** True when `pathname` is `href` or one of its sub-pages (`/docs` matches `/docs/faq`, not `/docsx`). */
export function isActive(pathname: string, href: string): boolean {
	return pathname === href || pathname.startsWith(href + '/');
}
