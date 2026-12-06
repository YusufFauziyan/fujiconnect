<script lang="ts" module>
	export type FeatureKind =
		| 'Coming Soon'
		| 'Requires Camera Integration'
		| 'Browser Not Supported'
		| 'Simulation Only'
		| 'Experimental'
		| 'Available';
</script>

<script lang="ts">
	let { kind, class: className = '' }: { kind: FeatureKind; class?: string } = $props();

	const tone: Record<FeatureKind, string> = {
		'Coming Soon': 'bg-muted text-muted-foreground',
		'Requires Camera Integration': 'bg-warning/12 text-warning',
		'Browser Not Supported': 'bg-destructive/10 text-destructive',
		'Simulation Only': 'bg-primary-soft text-primary',
		Experimental: 'bg-foreground/8 text-foreground',
		Available: 'bg-success/12 text-success'
	};
</script>

<span
	class="inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[0.7rem] font-medium whitespace-nowrap {tone[
		kind
	]} {className}"
>
	{kind}
</span>
