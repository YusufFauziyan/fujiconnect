<script lang="ts">
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import { ACCEPT_ATTR } from '#lib/services/storage/photo-import.js';

	let { onFiles, disabled = false }: { onFiles: (files: File[]) => void; disabled?: boolean } =
		$props();

	let dragging = $state(false);
	let input: HTMLInputElement;

	function take(list: FileList | null | undefined) {
		const files = Array.from(list ?? []);
		if (files.length) onFiles(files);
	}
</script>

<div
	role="region"
	aria-label="Import photos"
	ondragover={(e) => {
		e.preventDefault();
		dragging = !disabled;
	}}
	ondragleave={() => (dragging = false)}
	ondrop={(e) => {
		e.preventDefault();
		dragging = false;
		if (!disabled) take(e.dataTransfer?.files);
	}}
	class={[
		'flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors',
		dragging ? 'border-primary bg-primary-soft' : 'border-border bg-card'
	]}
>
	<span class="mb-4 grid size-12 place-items-center rounded-2xl bg-elevated text-primary">
		<ImagePlus class="size-5.5" aria-hidden="true" />
	</span>
	<p class="font-medium">Add photos from this device</p>
	<p class="mt-1 max-w-sm text-sm text-muted-foreground">
		<span class="hidden sm:inline">Drag and drop here, or choose files. </span>JPEG, PNG, WebP or
		HEIC, up to 150 MB each. Photos stay on this device.
	</p>
	<button
		type="button"
		{disabled}
		onclick={() => input.click()}
		class="mt-5 inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-50"
	>
		Choose photos
	</button>
	<input
		bind:this={input}
		type="file"
		accept={ACCEPT_ATTR}
		multiple
		class="sr-only"
		tabindex="-1"
		onchange={(e) => {
			take(e.currentTarget.files);
			e.currentTarget.value = '';
		}}
	/>
</div>
