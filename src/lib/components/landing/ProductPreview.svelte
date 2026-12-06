<!--
	Static illustration of the Connect screen for the landing page.
	It deliberately shows a disconnected state and empty readouts: no fabricated telemetry.
-->
<script lang="ts">
	import Wifi from '@lucide/svelte/icons/wifi';
	import Bluetooth from '@lucide/svelte/icons/bluetooth';
	import Camera from '@lucide/svelte/icons/camera';

	const readouts = ['ISO', 'Shutter', 'Aperture', 'EV'];
</script>

<figure class="relative mx-auto w-full max-w-[22rem]">
	<div
		class="rounded-[2.4rem] border border-white/10 bg-gradient-to-b from-elevated to-card p-2.5 shadow-card"
	>
		<div class="overflow-hidden rounded-[1.9rem] bg-background" aria-hidden="true">
			<div
				class="flex items-center justify-between px-5 pt-4 pb-3 text-[0.7rem] text-muted-foreground"
			>
				<span class="font-medium">Connect</span>
				<span class="mx-auto h-5 w-20 rounded-full bg-black"></span>
				<span class="font-mono">FujiConnect</span>
			</div>

			<div class="space-y-3 px-4 pb-5">
				<div class="rounded-2xl border border-border bg-card p-4">
					<div class="flex items-center gap-3">
						<span class="grid size-10 place-items-center rounded-xl bg-elevated">
							<Camera class="size-5 text-muted-foreground" />
						</span>
						<div class="min-w-0 flex-1">
							<p class="text-sm font-medium">Fujifilm camera</p>
							<p class="text-xs text-muted-foreground">No camera connected</p>
						</div>
						<span
							class="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[0.68rem] text-muted-foreground"
						>
							<span class="size-1.5 rounded-full bg-muted-foreground/70"></span>
							Disconnected
						</span>
					</div>
					<div class="mt-4 grid grid-cols-4 gap-2 border-t border-border pt-3">
						{#each readouts as label (label)}
							<div>
								<p class="text-[0.6rem] tracking-wide text-muted-foreground/70 uppercase">
									{label}
								</p>
								<p class="font-mono text-sm text-muted-foreground">—</p>
							</div>
						{/each}
					</div>
				</div>

				<p
					class="px-1 pt-1 text-[0.65rem] font-medium tracking-wide text-muted-foreground/70 uppercase"
				>
					Connection methods
				</p>
				<div class="divide-y divide-border rounded-2xl border border-border bg-card">
					<div class="flex items-center gap-3 p-3.5">
						<Wifi class="size-4 text-primary" />
						<span class="flex-1 text-sm">Camera Wi-Fi</span>
						<span class="rounded-full bg-warning/10 px-2 py-0.5 text-[0.65rem] text-warning">
							Needs verification
						</span>
					</div>
					<div class="flex items-center gap-3 p-3.5">
						<Bluetooth class="size-4 text-muted-foreground" />
						<span class="flex-1 text-sm text-muted-foreground">Bluetooth</span>
						<span
							class="rounded-full bg-destructive/10 px-2 py-0.5 text-[0.65rem] text-destructive"
						>
							Not in Safari
						</span>
					</div>
				</div>

				<div
					class="flex h-11 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-foreground"
				>
					Start Wi-Fi setup
				</div>
			</div>
		</div>
	</div>
	<figcaption class="mt-4 text-center text-xs text-muted-foreground">
		Interface preview · not live camera data
	</figcaption>
</figure>
