<script lang="ts">
	import { resolve } from '$app/paths';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import ProductPreview from '#lib/components/landing/ProductPreview.svelte';
	import ThemeToggle from '#lib/components/layout/ThemeToggle.svelte';
	import FeatureLabel, { type FeatureKind } from '#lib/components/layout/FeatureLabel.svelte';
	import { reveal } from '#lib/actions/reveal.js';
	import { site } from '#lib/config.js';

	const img = (name: string) => `/images/landing/${name}.jpg`;

	const features: {
		title: string;
		body: string;
		label: FeatureKind;
		image: string;
		ratio: string;
	}[] = [
		{
			title: 'Camera Connection',
			body: 'A guided setup that checks what your browser can really do before it promises anything.',
			label: 'Requires Camera Integration',
			image: 'feature-connection',
			ratio: 'sm:aspect-[3/2]'
		},
		{
			title: 'Photo Library',
			body: 'A fast, searchable gallery stored on your device, with metadata and a full-screen viewer.',
			label: 'Available',
			image: 'feature-library',
			ratio: 'sm:aspect-[4/5]'
		},
		{
			title: 'Photo Transfer',
			body: 'Import from your phone or computer today. Camera transfer stays separate and labeled.',
			label: 'Available',
			image: 'feature-transfer',
			ratio: 'sm:aspect-[4/3]'
		},
		{
			title: 'Remote Camera',
			body: 'A professional remote layout with shutter, exposure and focus controls.',
			label: 'Simulation Only',
			image: 'feature-remote',
			ratio: 'sm:aspect-[4/5]'
		},
		{
			title: 'Connection Monitoring',
			body: 'Browser capabilities, connection state and logs, kept on your device.',
			label: 'Available',
			image: 'feature-monitoring',
			ratio: 'sm:aspect-[4/3]'
		}
	];

	const apps: { name: string; body: string; label: FeatureKind; link: string; href: string }[] = [
		{
			name: 'iPhone',
			body: 'Bluetooth shutter, Wi-Fi photo transfer and live view straight from the camera, plus an on-device editor with film-style looks. Installed by sideloading; camera features are experimental.',
			label: 'Available',
			link: 'Install from GitHub',
			href: `${site.mobileUrl}#install`
		},
		{
			name: 'Android',
			body: 'In progress. The same app is being brought to Android phones.',
			label: 'Coming Soon',
			link: 'Follow on GitHub',
			href: site.mobileUrl
		}
	];

	type Support = 'yes' | 'no';
	const browsers: { name: string; app: Support; bluetooth: Support; note: string }[] = [
		{
			name: 'Safari & Chrome on iPhone/iPad',
			app: 'yes',
			bluetooth: 'no',
			note: 'Primary target. iOS browsers share WebKit: no Web Bluetooth, even from the Home Screen.'
		},
		{
			name: 'Safari on macOS',
			app: 'yes',
			bluetooth: 'no',
			note: 'Web Bluetooth is not implemented.'
		},
		{
			name: 'Chrome & Edge (desktop)',
			app: 'yes',
			bluetooth: 'yes',
			note: 'Bluetooth shutter remote over HTTPS (experimental).'
		},
		{
			name: 'Chrome on Android',
			app: 'yes',
			bluetooth: 'yes',
			note: 'Bluetooth shutter remote over HTTPS (experimental).'
		},
		{ name: 'Firefox', app: 'yes', bluetooth: 'no', note: 'Web Bluetooth is not implemented.' }
	];

	const limitations = [
		'Safari on iOS has no Web Bluetooth. Adding FujiConnect to the Home Screen does not change that.',
		'Fujifilm cameras talk over raw TCP, which no browser can open. Joining the camera’s Wi-Fi is not enough for a web page to reach your photos.',
		'Live view, settings and direct transfer need Wi-Fi and a native bridge. The Bluetooth shutter remote is experimental; the full remote runs in a clearly labeled Simulation Mode.',
		'Your photos stay on your device. Nothing is uploaded unless you explicitly choose to.'
	];

	// Product principles, not customer reviews: FujiConnect has no testimonials to show.
	const principles = [
		{
			quote: 'Your photos never leave this device unless you decide they should.',
			label: 'Privacy',
			image: 'principle-1'
		},
		{
			quote: 'If a feature cannot reach a real camera, the interface says so. No fake telemetry.',
			label: 'Honesty',
			image: 'principle-2'
		},
		{
			quote:
				'Built for the phone in your pocket: one hand, bright sunlight, a shot about to happen.',
			label: 'Mobile first',
			image: 'principle-3'
		}
	];
	let scrollY = $state(0);
	const scrolled = $derived(scrollY > 24);

	let principle = $state(0);
	const step = (d: number) => (principle = (principle + d + principles.length) % principles.length);
</script>

<svelte:head>
	<title>{site.name} · Your Camera. Your Connection.</title>
	<meta name="description" content={site.tagline} />
	<link rel="preload" as="image" href={img('hero')} />
</svelte:head>

{#snippet supportIcon(s: Support)}
	{#if s === 'yes'}
		<Check class="mx-auto size-4 text-success" aria-label="Supported" />
	{:else}
		<X class="mx-auto size-4 text-destructive" aria-label="Not supported" />
	{/if}
{/snippet}

<svelte:window bind:scrollY />

<div class="overflow-x-clip bg-background">
	<!-- Fixed nav: transparent over the hero, then a translucent blurred bar once the page scrolls. -->
	<nav
		class={[
			'fixed inset-x-0 top-0 z-50 border-b pt-[env(safe-area-inset-top)] transition-[background-color,border-color,color,box-shadow,backdrop-filter] duration-500 ease-out',
			scrolled
				? 'border-border/60 bg-background/70 text-foreground shadow-[0_8px_30px_-18px_rgb(0_0_0/0.35)] backdrop-blur-xl backdrop-saturate-150'
				: 'border-transparent bg-transparent text-white'
		]}
		aria-label="Main"
	>
		<div class="mx-auto flex h-16 max-w-7xl items-center gap-2 px-5 sm:px-8">
			<a href={resolve('/')} class="text-[1.05rem] font-semibold tracking-tight">
				Fuji<span class={scrolled ? 'text-primary' : ''}>Connect</span>
			</a>
			<div class="ml-auto hidden items-center gap-1 text-sm md:flex">
				{#each [['#features', 'Features'], ['#apps', 'Apps'], ['#compatibility', 'Compatibility']] as [href, label] (href)}
					<a {href} class="rounded-full px-3 py-2 opacity-80 transition-opacity hover:opacity-100">
						{label}
					</a>
				{/each}
				<a
					href={resolve('/(app)/docs')}
					class="rounded-full px-3 py-2 opacity-80 transition-opacity hover:opacity-100"
				>
					Docs
				</a>
			</div>
			<a href={resolve('/(app)/docs')} class="ml-auto px-2 py-2 text-sm opacity-80 md:hidden">
				Docs
			</a>
			<ThemeToggle class={scrolled ? '' : 'text-white/80 hover:bg-white/10 hover:text-white'} />
			<a
				href={resolve('/(app)/dashboard')}
				class={[
					'inline-flex h-10 items-center rounded-full px-4 text-sm font-medium transition-colors duration-500',
					scrolled
						? 'bg-primary text-primary-foreground hover:bg-primary/85'
						: 'bg-white text-black hover:bg-white/85'
				]}
			>
				Open App
			</a>
		</div>
	</nav>

	<!-- Hero: full-bleed photograph with the oversized serif wordmark. -->
	<header class="relative isolate flex min-h-[92svh] flex-col overflow-hidden bg-black text-white">
		<img
			src={img('hero')}
			alt="A photographer framing a shot with a film camera"
			class="hero-settle scroll-hero-photo absolute inset-0 -z-10 size-full object-cover object-[50%_35%] opacity-80"
			fetchpriority="high"
			width="1800"
			height="1200"
		/>
		<div
			class="absolute inset-0 -z-10 bg-gradient-to-b from-black/50 via-black/10 to-black/80"
			aria-hidden="true"
		></div>

		<p
			class="page-enter scroll-lift pointer-events-none mt-[calc(5rem+env(safe-area-inset-top))] px-3 text-center font-display text-[clamp(3.2rem,15.5vw,15rem)] leading-[0.85] font-medium tracking-[-0.03em] select-none"
			aria-hidden="true"
		>
			FujiConnect
		</p>

		<div class="stagger mt-auto max-w-2xl px-5 pb-28 sm:px-8 sm:pb-32">
			<h1 class="font-display text-4xl leading-[1.05] font-medium sm:text-6xl">
				Your Camera.<br />Your Connection.
			</h1>
			<p class="mt-4 max-w-md text-base text-white/80 sm:text-lg">{site.tagline}</p>
			<div class="mt-7 flex flex-col gap-3 sm:flex-row">
				<a
					href={resolve('/(app)/dashboard')}
					class="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 font-medium text-black transition-colors hover:bg-white/85"
				>
					Open App <ArrowRight class="size-4" />
				</a>
				<a
					href="#features"
					class="inline-flex h-12 items-center justify-center rounded-full border border-white/40 px-6 font-medium transition-colors hover:bg-white/10"
				>
					Explore Features
				</a>
			</div>
		</div>
	</header>

	<!-- Two inset photographs overlapping the hero edge, as in an editorial spread. -->
	<div class="relative z-10 -mt-20 flex justify-end gap-3 px-5 sm:-mt-24 sm:px-8">
		<img
			use:reveal
			src={img('inset-a')}
			alt="A photographer holding a twin-lens camera"
			class="aspect-[4/3] w-[38%] max-w-xs rounded-sm object-cover shadow-card"
			loading="lazy"
			width="800"
			height="600"
		/>
		<img
			use:reveal={1}
			src={img('inset-b')}
			alt="A person looking out over the water"
			class="aspect-[4/3] w-[38%] max-w-xs rounded-sm object-cover shadow-card"
			loading="lazy"
			width="800"
			height="600"
		/>
	</div>

	<main>
		<!-- Behind the Lens -->
		<section class="mx-auto max-w-6xl px-5 pt-20 pb-16 sm:px-8 sm:pt-28">
			<div class="grid items-end gap-6 md:grid-cols-[1.2fr_1fr]">
				<h2 use:reveal class="font-display text-5xl font-medium tracking-tight sm:text-7xl">
					Behind the Lens
				</h2>
				<div use:reveal={1} class="text-sm leading-6 text-muted-foreground md:text-right">
					<p class="reveal-text">
						FujiConnect is a personal companion for Fujifilm shooters: import, browse and organise
						your photographs on your phone, and check exactly what your browser can do with your
						camera. Every feature is labeled with what is real today.
					</p>
					<a
						href={resolve('/(app)/docs')}
						class="mt-3 inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
					>
						Read the docs <ArrowRight class="size-3.5" />
					</a>
				</div>
			</div>
			<div class="mt-10 grid grid-cols-3 gap-3 sm:gap-5">
				{#each [{ n: 'lens-portrait', a: 'Portrait of a woman in soft light' }, { n: 'lens-landscape', a: 'A hiker reflected in a mountain lake' }, { n: 'lens-camera', a: 'A vintage rangefinder camera' }] as p, i (p.n)}
					<img
						use:reveal={i}
						src={img(p.n)}
						alt={p.a}
						class={[
							'w-full rounded-sm object-cover',
							i === 1 ? 'mt-8 aspect-[4/3] self-start' : 'aspect-[4/5]'
						]}
						loading="lazy"
					/>
				{/each}
			</div>
		</section>

		<!-- Features, laid out like a portfolio -->
		<section id="features" class="mx-auto max-w-6xl scroll-mt-6 px-5 py-16 sm:px-8">
			<h2
				use:reveal
				class="text-right font-display text-5xl font-medium tracking-tight sm:text-7xl"
			>
				Features
			</h2>
			<div class="mt-10 grid gap-x-6 gap-y-12 sm:grid-cols-2">
				{#each features as f, i (f.title)}
					<article use:reveal={i % 2} class={i % 2 === 1 ? 'sm:mt-24' : ''}>
						<div class="overflow-hidden rounded-sm">
							<img
								src={img(f.image)}
								alt=""
								class="aspect-[4/3] {f.ratio} scroll-zoom w-full object-cover"
								loading="lazy"
							/>
						</div>
						<div class="mt-3 flex items-baseline gap-3">
							<h3 class="font-display text-xl font-medium">{f.title}</h3>
							<span class="ml-auto font-display text-lg text-muted-foreground tabular-nums">
								{String(i + 1).padStart(2, '0')}
							</span>
						</div>
						<p class="mt-1 max-w-sm text-sm text-muted-foreground">{f.body}</p>
						<FeatureLabel kind={f.label} class="mt-3" />
					</article>
				{/each}
			</div>
			<a
				href={resolve('/(app)/dashboard')}
				class="mt-12 inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
			>
				Open the app <ArrowRight class="size-3.5" />
			</a>
		</section>

		<!-- Native phone apps -->
		<section id="apps" class="mx-auto max-w-6xl scroll-mt-6 px-5 py-16 sm:px-8">
			<h2 use:reveal class="font-display text-5xl font-medium tracking-tight sm:text-7xl">
				On Your Phone
			</h2>
			<p use:reveal class="mt-4 max-w-xl text-sm leading-6 text-muted-foreground">
				A browser cannot open the camera’s Wi-Fi connection. The native app can: it talks to the
				camera directly, with no computer in between, and your photos stay on the phone.
			</p>
			<div class="mt-10 grid gap-5 sm:grid-cols-2">
				{#each apps as a, i (a.name)}
					<article
						use:reveal={i}
						class="flex flex-col rounded-2xl border border-border bg-card p-6"
					>
						<div class="flex items-center gap-3">
							<Smartphone class="size-5 text-primary" aria-hidden="true" />
							<h3 class="font-display text-xl font-medium">{a.name}</h3>
							<FeatureLabel kind={a.label} class="ml-auto" />
						</div>
						<p class="mt-3 text-sm text-muted-foreground">{a.body}</p>
						<a
							href={a.href}
							rel="external noopener"
							target="_blank"
							class="mt-auto inline-flex min-h-11 items-center gap-1 pt-4 text-sm font-medium underline-offset-4 hover:underline"
						>
							{a.link}
							<ArrowUpRight class="size-3.5" />
						</a>
					</article>
				{/each}
			</div>
		</section>

		<!-- Full-bleed banner with the interface preview -->
		<section class="relative isolate overflow-hidden bg-black py-16 text-white sm:py-24">
			<img
				src={img('banner')}
				alt=""
				class="parallax absolute inset-0 -z-10 size-full object-cover opacity-55"
				loading="lazy"
			/>
			<div class="mx-auto grid max-w-6xl items-center gap-12 px-5 sm:px-8 md:grid-cols-2">
				<div use:reveal>
					<p class="text-xs tracking-[0.2em] text-white/70 uppercase">The interface</p>
					<h2 class="mt-3 font-display text-4xl font-medium sm:text-5xl">Honest by design</h2>
					<p class="mt-4 max-w-md text-white/80">
						The connection screen shows exactly what your browser supports. When no camera is
						connected, it shows nothing rather than invented numbers.
					</p>
				</div>
				<div use:reveal={1}><ProductPreview /></div>
			</div>
		</section>

		<!-- Compatibility -->
		<section id="compatibility" class="mx-auto max-w-6xl scroll-mt-6 px-5 py-20 sm:px-8">
			<h2 use:reveal class="font-display text-5xl font-medium tracking-tight sm:text-7xl">
				What Works Where
			</h2>
			<div class="mt-10 grid items-start gap-8 md:grid-cols-[1fr_1.6fr]">
				<figure use:reveal>
					<img
						src={img('compat')}
						alt="A hiker looking over a misty valley"
						class="aspect-[4/5] w-full rounded-sm object-cover"
						loading="lazy"
					/>
					<figcaption class="mt-3">
						<p class="font-display text-xl font-medium">Every Fujifilm camera</p>
						<p class="mt-1 text-sm text-muted-foreground">
							FujiConnect is camera-agnostic. Direct Wi-Fi and Bluetooth control are under
							investigation for all models; the photo library works with any JPEG, PNG, WebP or HEIC
							file.
						</p>
					</figcaption>
				</figure>

				<div use:reveal={1} class="overflow-hidden rounded-2xl border border-border bg-card">
					<table class="w-full text-left text-sm">
						<thead class="border-b border-border text-xs text-muted-foreground">
							<tr>
								<th scope="col" class="px-4 py-3 font-medium sm:px-5">Browser</th>
								<th scope="col" class="px-2 py-3 text-center font-medium">App</th>
								<th scope="col" class="px-2 py-3 text-center font-medium">Bluetooth</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border">
							{#each browsers as b (b.name)}
								<tr>
									<th scope="row" class="px-4 py-4 align-top font-normal sm:px-5">
										<p class="font-medium">{b.name}</p>
										<p class="mt-0.5 text-xs text-muted-foreground">{b.note}</p>
									</th>
									<td class="px-2 py-4 align-top">{@render supportIcon(b.app)}</td>
									<td class="px-2 py-4 align-top">{@render supportIcon(b.bluetooth)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>

			<div
				use:reveal
				id="limitations"
				class="mt-12 rounded-2xl border border-warning/25 bg-warning/[0.06] p-6 sm:p-8"
			>
				<div class="flex items-center gap-2.5 text-warning">
					<TriangleAlert class="size-5" aria-hidden="true" />
					<h2 class="text-lg font-semibold">Technical limitations</h2>
				</div>
				<ul class="mt-5 grid gap-4 sm:grid-cols-2">
					{#each limitations as item (item)}
						<li class="flex gap-3 text-sm text-muted-foreground">
							<span class="mt-2 size-1 shrink-0 rounded-full bg-warning/70"></span>
							{item}
						</li>
					{/each}
				</ul>
			</div>
		</section>

		<!-- Principles carousel -->
		<section class="mx-auto max-w-6xl px-5 py-16 sm:px-8">
			<h2
				use:reveal
				class="text-right font-display text-5xl font-medium tracking-tight sm:text-7xl"
			>
				Our Principles
			</h2>
			<div
				use:reveal
				class="mt-10 grid items-center gap-8 md:grid-cols-[1.5fr_1fr]"
				aria-live="polite"
			>
				{#key principle}
					<img
						src={img(principles[principle].image)}
						alt=""
						class="page-enter aspect-[4/3] w-full rounded-sm object-cover"
						loading="lazy"
					/>
				{/key}
				<div>
					{#key principle}
						<blockquote class="page-enter">
							<p class="font-display text-2xl leading-snug sm:text-3xl">
								“{principles[principle].quote}”
							</p>
							<footer class="mt-4 text-sm text-muted-foreground">
								— {principles[principle].label}
							</footer>
						</blockquote>
					{/key}
					<div class="mt-8 flex items-center gap-2">
						<button
							type="button"
							onclick={() => step(-1)}
							class="grid size-11 place-items-center rounded-full border border-border transition-colors hover:bg-muted"
							aria-label="Previous principle"
						>
							<ChevronLeft class="size-4" />
						</button>
						<button
							type="button"
							onclick={() => step(1)}
							class="grid size-11 place-items-center rounded-full border border-border transition-colors hover:bg-muted"
							aria-label="Next principle"
						>
							<ChevronRight class="size-4" />
						</button>
						<span class="ml-2 text-sm text-muted-foreground tabular-nums">
							{principle + 1} / {principles.length}
						</span>
					</div>
				</div>
			</div>
		</section>

		<!-- Call to action -->
		<section class="px-5 py-10 sm:px-8">
			<div
				use:reveal
				class="relative isolate mx-auto max-w-6xl overflow-hidden rounded-sm bg-black px-6 py-20 text-center text-white"
			>
				<img
					src={img('cta')}
					alt=""
					class="parallax absolute inset-0 -z-10 size-full object-cover opacity-45"
					loading="lazy"
				/>
				<h2 class="mx-auto max-w-xl font-display text-4xl font-medium sm:text-5xl">
					Start with what works today
				</h2>
				<p class="mx-auto mt-4 max-w-md text-white/80">
					Bring your photographs into a private, offline library, and explore the camera tools in
					Simulation Mode.
				</p>
				<a
					href={resolve('/(app)/dashboard')}
					class="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-medium text-black transition-colors hover:bg-white/85"
				>
					Open App <ArrowRight class="size-4" />
				</a>
			</div>
		</section>
	</main>

	<footer class="mt-10 overflow-hidden bg-[#0c0e12] text-white">
		<div class="mx-auto grid max-w-6xl gap-8 px-5 pt-14 sm:px-8 md:grid-cols-[1.4fr_1fr]">
			<div>
				<h2 class="font-display text-3xl font-medium">Learn the workflow</h2>
				<p class="mt-3 max-w-md text-sm text-white/65">
					Setup guides, browser compatibility, troubleshooting and the technical architecture.
					FujiConnect is an independent project, not affiliated with, endorsed by or sponsored by
					FUJIFILM Corporation. Fujifilm is a trademark of its owner.
				</p>
			</div>
			<nav class="flex flex-col gap-2 text-sm md:items-end" aria-label="Footer">
				<a href={resolve('/(app)/docs')} class="inline-flex items-center gap-1 hover:underline">
					Documentation <ArrowUpRight class="size-3.5" />
				</a>
				<a href={resolve('/(app)/settings')} class="inline-flex items-center gap-1 hover:underline">
					About <ArrowUpRight class="size-3.5" />
				</a>
				{#if site.githubUrl}
					<a href={site.githubUrl} rel="external noopener" target="_blank" class="hover:underline">
						GitHub
					</a>
				{:else}
					<span class="text-white/40" title="The repository is not published yet">
						GitHub (not published)
					</span>
				{/if}
			</nav>
		</div>
		<p
			class="mt-10 pb-[env(safe-area-inset-bottom)] text-center font-display text-[clamp(3.2rem,15.5vw,15rem)] leading-[0.8] font-medium tracking-[-0.03em] text-white/90 select-none"
			aria-hidden="true"
		>
			FujiConnect
		</p>
	</footer>
</div>
