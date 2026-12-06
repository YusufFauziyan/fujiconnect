<script lang="ts">
	import type { CameraSettings, LiveViewSource } from '#lib/types/camera.js';

	let {
		source,
		settings,
		showGrid = true,
		flash = 0,
		onFocus
	}: {
		source: LiveViewSource | null;
		settings: CameraSettings;
		showGrid?: boolean;
		/** Increment to trigger the capture flash. */
		flash?: number;
		onFocus?: (point: { x: number; y: number }) => void;
	} = $props();

	let canvas = $state<HTMLCanvasElement>();
	let width = $state(0);
	let height = $state(0);

	$effect(() => {
		if (!canvas || !source) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		let raf = 0;
		const frame = (t: number) => {
			const dpr = Math.min(devicePixelRatio || 1, 2);
			const w = Math.round(width * dpr);
			const h = Math.round(height * dpr);
			if (canvas!.width !== w || canvas!.height !== h) {
				canvas!.width = w;
				canvas!.height = h;
			}
			if (!document.hidden) source.draw(ctx, w, h, t);
			raf = requestAnimationFrame(frame);
		};
		raf = requestAnimationFrame(frame);
		return () => cancelAnimationFrame(raf);
	});

	function tap(e: PointerEvent) {
		if (!onFocus || settings.focusMode === 'MF') return;
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		onFocus({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
	}
</script>

<div
	class="relative aspect-[3/2] w-full overflow-hidden rounded-2xl bg-black select-none"
	bind:clientWidth={width}
	bind:clientHeight={height}
	onpointerdown={tap}
	role="img"
	aria-label="Live view{source?.simulated ? ' (simulated scene)' : ''}. Tap to set the focus point."
>
	<canvas bind:this={canvas} class="absolute inset-0 size-full"></canvas>

	{#if showGrid}
		<div
			class="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
			aria-hidden="true"
		>
			{#each Array(9) as _, i (i)}<span class="border-[0.5px] border-white/15"></span>{/each}
		</div>
	{/if}

	{#if settings.focusMode !== 'MF'}
		<span
			class="pointer-events-none absolute size-14 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-[#7CFC9A] transition-all duration-200"
			style="left: {settings.focusPoint.x * 100}%; top: {settings.focusPoint.y * 100}%"
			aria-hidden="true"
		></span>
	{/if}

	{#if source?.simulated}
		<span
			class="pointer-events-none absolute top-3 right-3 rounded-md bg-black/55 px-2 py-1 font-mono text-[0.65rem] font-semibold tracking-widest text-white"
		>
			SIMULATION
		</span>
	{/if}

	{#key flash}
		{#if flash > 0}<span
				class="capture-flash pointer-events-none absolute inset-0 bg-white"
				aria-hidden="true"
			></span>{/if}
	{/key}
</div>

<style>
	.capture-flash {
		animation: flash 0.35s ease-out forwards;
	}
	@keyframes flash {
		from {
			opacity: 0.9;
		}
		to {
			opacity: 0;
		}
	}
</style>
