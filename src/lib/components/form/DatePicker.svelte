<script lang="ts">
	import { Popover } from 'bits-ui';
	import Calendar from '@lucide/svelte/icons/calendar';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import X from '@lucide/svelte/icons/x';
	import { cn } from '#lib/utils.js';
	import { controlCls, popupCls } from './control.js';

	let {
		value,
		onChange,
		placeholder = 'Pick a date',
		isEnabled,
		defaultMonth,
		class: className,
		'aria-label': ariaLabel
	}: {
		/** YYYY-MM-DD, or '' for none. */
		value: string;
		onChange: (ymd: string) => void;
		placeholder?: string;
		/** Days for which this returns false are greyed out (e.g. days without photos). */
		isEnabled?: (ymd: string) => boolean;
		/** YYYY-MM-DD whose month is shown when nothing is selected (default: today). */
		defaultMonth?: string;
		class?: string;
		'aria-label'?: string;
	} = $props();

	const toYmd = (d: Date) =>
		`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	const parse = (ymd: string) => {
		const [y, m, d] = ymd.split('-').map(Number);
		return new Date(y, m - 1, d);
	};

	let open = $state(false);
	let view = $state(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
	const todayYmd = toYmd(new Date());

	// Open on the selected month.
	$effect(() => {
		const start = value || defaultMonth;
		if (open && start) {
			const d = parse(start);
			view = new Date(d.getFullYear(), d.getMonth(), 1);
		}
	});

	const monthLabel = $derived(view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
	// Monday first; 2024-01-01 was a Monday.
	const weekdays = Array.from({ length: 7 }, (_, i) =>
		new Date(2024, 0, 1 + i).toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2)
	);
	// 6 rows × 7 days, starting on the Monday on or before the 1st.
	const days = $derived.by(() => {
		const offset = (view.getDay() + 6) % 7;
		return Array.from(
			{ length: 42 },
			(_, i) => new Date(view.getFullYear(), view.getMonth(), 1 - offset + i)
		);
	});
	const label = $derived(
		value
			? parse(value).toLocaleDateString('en-US', {
					weekday: 'short',
					day: 'numeric',
					month: 'short',
					year: 'numeric'
				})
			: ''
	);
	const shift = (months: number) =>
		(view = new Date(view.getFullYear(), view.getMonth() + months, 1));
</script>

<Popover.Root bind:open>
	<div class={cn('relative', className)}>
		<Popover.Trigger
			aria-label={ariaLabel}
			class={cn(
				controlCls,
				'flex h-11 items-center gap-2 pr-9 pl-3 text-left data-[state=open]:border-primary data-[state=open]:ring-3 data-[state=open]:ring-ring/20'
			)}
		>
			<Calendar class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
			<span class={['min-w-0 flex-1 truncate', !label && 'text-muted-foreground/80']}>
				{label || placeholder}
			</span>
		</Popover.Trigger>
		{#if value}
			<button
				type="button"
				aria-label="Clear date"
				onclick={() => onChange('')}
				class="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground"
			>
				<X class="size-4" />
			</button>
		{/if}
	</div>
	<Popover.Portal>
		<Popover.Content
			sideOffset={6}
			align="start"
			class={cn(popupCls, 'w-[19rem] origin-(--bits-popover-content-transform-origin) p-3')}
		>
			<div class="mb-2 flex items-center justify-between">
				<button
					type="button"
					class="grid size-9 place-items-center rounded-lg hover:bg-muted"
					aria-label="Previous month"
					onclick={() => shift(-1)}
				>
					<ChevronLeft class="size-4" />
				</button>
				<span class="text-sm font-semibold">{monthLabel}</span>
				<button
					type="button"
					class="grid size-9 place-items-center rounded-lg hover:bg-muted"
					aria-label="Next month"
					onclick={() => shift(1)}
				>
					<ChevronRight class="size-4" />
				</button>
			</div>
			<div class="grid grid-cols-7 gap-0.5 text-center">
				{#each weekdays as w (w)}
					<span class="py-1 text-[11px] font-medium text-muted-foreground">{w}</span>
				{/each}
				{#each days as day (day.getTime())}
					{@const ymd = toYmd(day)}
					{@const outside = day.getMonth() !== view.getMonth()}
					{@const on = ymd === value}
					{@const enabled = isEnabled?.(ymd) ?? true}
					<button
						type="button"
						disabled={!enabled}
						aria-pressed={on}
						aria-label={day.toLocaleDateString('en-US', { dateStyle: 'full' })}
						onclick={() => {
							onChange(ymd);
							open = false;
						}}
						class={[
							'flex h-9 items-center justify-center rounded-lg text-sm tabular-nums transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-30',
							outside && 'text-muted-foreground/50',
							ymd === todayYmd &&
								!on &&
								'font-semibold text-primary ring-1 ring-primary/40 ring-inset',
							enabled && !on && isEnabled && 'font-medium',
							on && 'bg-primary font-semibold text-primary-foreground hover:bg-primary'
						]}
					>
						{day.getDate()}
					</button>
				{/each}
			</div>
			<div class="mt-3 flex items-center justify-between gap-2">
				<button
					type="button"
					class="h-9 rounded-lg px-3 text-sm hover:bg-muted"
					onclick={() => {
						onChange('');
						open = false;
					}}
				>
					All dates
				</button>
				<button
					type="button"
					class="h-9 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground"
					onclick={() => (open = false)}
				>
					Done
				</button>
			</div>
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
