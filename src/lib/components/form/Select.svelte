<script lang="ts" generics="T extends string">
	import { Select } from 'bits-ui';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { cn } from '#lib/utils.js';
	import { controlCls, popupCls } from './control.js';

	let {
		value,
		options,
		onChange,
		disabled = false,
		class: className,
		'aria-label': ariaLabel,
		id
	}: {
		value: T;
		options: { value: T; label: string; hint?: string }[];
		onChange: (value: T) => void;
		disabled?: boolean;
		class?: string;
		'aria-label'?: string;
		id?: string;
	} = $props();

	const selected = $derived(options.find((o) => o.value === value));
	function pick(v: string) {
		const o = options.find((x) => x.value === v);
		if (o) onChange(o.value);
	}
</script>

<Select.Root type="single" {value} onValueChange={pick} items={options} {disabled}>
	<Select.Trigger
		{id}
		aria-label={ariaLabel}
		class={cn(
			controlCls,
			'flex h-11 w-auto min-w-36 items-center justify-between gap-2 pr-2.5 pl-3 text-left data-[state=open]:border-primary data-[state=open]:ring-3 data-[state=open]:ring-ring/20',
			className
		)}
	>
		<span class="min-w-0 flex-1 truncate">{selected?.label ?? ''}</span>
		<ChevronDown class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
	</Select.Trigger>
	<Select.Portal>
		<Select.Content
			sideOffset={6}
			class={cn(
				popupCls,
				'max-h-[min(22rem,var(--bits-select-content-available-height))] w-(--bits-select-anchor-width) min-w-44 origin-(--bits-select-content-transform-origin) overflow-y-auto p-1'
			)}
		>
			<Select.Viewport>
				{#each options as o (o.value)}
					<Select.Item
						value={o.value}
						label={o.label}
						class="flex min-h-11 cursor-default items-center gap-2 rounded-lg px-2.5 text-sm outline-none select-none data-highlighted:bg-muted data-selected:font-medium data-selected:text-primary"
					>
						{#snippet children({ selected: on })}
							<span class="min-w-0 flex-1 truncate">{o.label}</span>
							{#if o.hint}<span class="shrink-0 text-xs text-muted-foreground">{o.hint}</span>{/if}
							<Check class={['size-4 shrink-0', !on && 'opacity-0']} aria-hidden="true" />
						{/snippet}
					</Select.Item>
				{/each}
			</Select.Viewport>
		</Select.Content>
	</Select.Portal>
</Select.Root>
