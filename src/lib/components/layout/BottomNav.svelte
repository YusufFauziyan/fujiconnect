<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { navItems, isActive } from '#lib/nav.js';

	const primary = navItems.filter((i) => i.primary);
	const more = navItems.filter((i) => !i.primary);

	let moreOpen = $state(false);
	const moreActive = $derived(more.some((i) => isActive(page.url.pathname, resolve(i.route))));

	const activeIndex = $derived(
		primary.findIndex((i) => isActive(page.url.pathname, resolve(i.route)))
	);

	// Drag to switch tabs (iOS style): the lens follows the finger, release opens the tab under it.
	// A plain tap never starts a drag, so links keep working normally.
	const DRAG_THRESHOLD = 6;
	let bar = $state<HTMLUListElement>();
	let press: { id: number; x: number } | null = null;
	let dragX = $state<number | null>(null); // lens offset in px while dragging
	let pendingIndex = $state<number | null>(null); // released tab, until navigation lands

	const lensWidth = () => (bar ? (bar.clientWidth - 8) / primary.length : 0);
	const dragIndex = $derived(dragX === null ? null : Math.round(dragX / Math.max(lensWidth(), 1)));
	const shownIndex = $derived(dragIndex ?? pendingIndex ?? activeIndex);

	function lensOffset(clientX: number) {
		const rect = bar!.getBoundingClientRect();
		const w = lensWidth();
		return Math.min(Math.max(clientX - rect.left - 4 - w / 2, 0), rect.width - 8 - w);
	}

	function onPointerDown(e: PointerEvent) {
		if (e.button !== 0) return;
		press = { id: e.pointerId, x: e.clientX };
	}

	function onPointerMove(e: PointerEvent) {
		if (!press || e.pointerId !== press.id) return;
		if (dragX === null) {
			if (Math.abs(e.clientX - press.x) < DRAG_THRESHOLD) return;
			// Capturing retargets the eventual click to the bar, so the link under the start point won't fire.
			bar!.setPointerCapture(e.pointerId);
		}
		dragX = lensOffset(e.clientX);
	}

	async function onPointerUp(e: PointerEvent) {
		if (!press || e.pointerId !== press.id) return;
		press = null;
		if (dragX === null) return;
		const index = dragIndex ?? activeIndex;
		dragX = null;
		if (index === activeIndex) return;
		pendingIndex = index;
		await goto(resolve(primary[index].route));
		pendingIndex = null;
	}

	function onPointerCancel() {
		press = null;
		dragX = null;
	}
</script>

<!-- Floating glass tab bar: four tabs with a sliding lens, plus a round "More" button. -->
<nav
	class="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex justify-center gap-2.5 px-3"
	aria-label="Main"
>
	<ul
		bind:this={bar}
		class="pointer-events-auto relative flex h-16 w-full max-w-sm touch-none rounded-full glass p-1 select-none [-webkit-touch-callout:none]"
		onpointerdown={onPointerDown}
		onpointermove={onPointerMove}
		onpointerup={onPointerUp}
		onpointercancel={onPointerCancel}
	>
		<li
			aria-hidden="true"
			class={[
				'absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-full glass-lens motion-reduce:transition-none',
				dragX === null
					? 'transition-[translate,opacity,scale] duration-500 ease-[cubic-bezier(0.34,1.25,0.64,1)]'
					: 'scale-x-105 scale-y-110 transition-[scale] duration-200'
			]}
			style:translate={dragX === null ? `${Math.max(shownIndex, 0) * 100}% 0` : `${dragX}px 0`}
			style:opacity={shownIndex < 0 ? 0 : 1}
		></li>
		{#each primary as item, i (item.route)}
			{@const active = i === shownIndex}
			<li class="relative flex flex-1">
				<a
					href={resolve(item.route)}
					draggable="false"
					aria-current={i === activeIndex ? 'page' : undefined}
					class={[
						'flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[0.68rem] font-medium transition-[color,scale] duration-300 active:scale-90',
						active ? 'text-primary' : 'text-foreground/80'
					]}
				>
					<item.icon class="size-[1.35rem]" strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" />
					{item.label}
				</a>
			</li>
		{/each}
	</ul>
	<button
		type="button"
		class={[
			'pointer-events-auto flex size-16 shrink-0 items-center justify-center rounded-full glass transition-[color,scale] duration-300 active:scale-90',
			moreActive ? 'text-primary' : 'text-foreground/80'
		]}
		aria-label="More"
		aria-haspopup="dialog"
		aria-expanded={moreOpen}
		onclick={() => (moreOpen = true)}
	>
		<Ellipsis class="size-6" strokeWidth={moreActive ? 2.4 : 2} aria-hidden="true" />
	</button>
</nav>

<Sheet.Root bind:open={moreOpen}>
	<Sheet.Content side="bottom" class="rounded-t-2xl px-3 pt-5 pb-safe">
		<Sheet.Header class="px-3 pt-0">
			<Sheet.Title>More</Sheet.Title>
		</Sheet.Header>
		<ul class="pb-4">
			{#each more as item (item.route)}
				{@const active = isActive(page.url.pathname, resolve(item.route))}
				<li>
					<a
						href={resolve(item.route)}
						onclick={() => (moreOpen = false)}
						aria-current={active ? 'page' : undefined}
						class={[
							'flex h-12 items-center gap-3 rounded-xl px-3 text-[0.95rem] transition-colors',
							active ? 'bg-primary-soft text-primary' : 'active:bg-muted'
						]}
					>
						<item.icon class="size-5 shrink-0" aria-hidden="true" />
						{item.label}
					</a>
				</li>
			{/each}
		</ul>
	</Sheet.Content>
</Sheet.Root>
