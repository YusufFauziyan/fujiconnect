import { describe, expect, it } from 'vitest';
import { isActive, navItems } from './nav.js';

describe('isActive', () => {
	it('matches the route and its sub-pages only', () => {
		expect(isActive('/docs', '/docs')).toBe(true);
		expect(isActive('/docs/troubleshooting', '/docs')).toBe(true);
		expect(isActive('/docsx', '/docs')).toBe(false);
		expect(isActive('/', '/dashboard')).toBe(false);
	});
});

describe('navItems', () => {
	it('has unique routes and at most 4 primary items (bottom bar + "More")', () => {
		expect(new Set(navItems.map((i) => i.route)).size).toBe(navItems.length);
		expect(navItems.filter((i) => i.primary).length).toBeLessThanOrEqual(4);
	});
});
