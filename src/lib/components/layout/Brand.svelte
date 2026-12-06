<script lang="ts">
	import { resolve } from '$app/paths';
	import { site } from '#lib/config.js';
</script>

<!-- Text-only wordmark: no camera-maker logo or wordmark styling. -->
<a
	href={resolve('/')}
	class="rounded-md text-[1.05rem] font-semibold tracking-tight"
	aria-label="{site.name} landing page"
>
	Fuji<span class="text-primary">Connect</span>
</a>
