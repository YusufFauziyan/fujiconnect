# AGENTS.md

Instructions for AI coding agents (and humans) working on FujiConnect.
For the user-facing tutorial, see [README.md](README.md).

## Commands

Run from the repository root. Package manager: **pnpm** (never npm or yarn).

| Task                       | Command                                                       |
| -------------------------- | ------------------------------------------------------------- |
| Install dependencies       | `pnpm install`                                                |
| Dev server                 | `pnpm dev` (http://localhost:5173)                            |
| Dev server on LAN (iPhone) | `pnpm dev --host`                                             |
| USB bridge (standalone)    | `pnpm bridge` (also auto-started by `pnpm dev` / `preview`)   |
| Type check                 | `pnpm check`                                                  |
| Lint (Prettier + ESLint)   | `pnpm lint`                                                   |
| Auto-format                | `pnpm format`                                                 |
| Unit tests (once)          | `pnpm test`                                                   |
| Unit tests (watch)         | `pnpm test:unit`                                              |
| Production build           | `pnpm build`                                                  |
| Preview production build   | `pnpm preview`                                                |
| Add a shadcn component     | `pnpm dlx shadcn-svelte@latest add <name>` then `pnpm format` |

**Definition of done** for every change, in this order:

```bash
pnpm format && pnpm check && pnpm lint && pnpm test && pnpm build
```

All five must pass. Do not move to the next phase with failures.

## Non-negotiable rules

1. **English only.** Code, identifiers, comments, UI text, docs and error messages.
2. **No fake camera functionality.** Never show simulated values as real camera data. Simulated UI must be labeled "Simulation Mode". Unbuilt features must be labeled "Coming Soon", "Requires Camera Integration", "Browser Not Supported" or "Simulation Only".
3. **No invented protocol details.** Do not make up Fujifilm endpoints, packet formats, auth steps or commands. Implement a real adapter only after the behavior is verified from documentation or an existing open-source implementation, and cite the source.
4. **Mock and real adapters stay separate.** Never mix their code paths.
5. **No fake Bluetooth.** Safari and every other browser on iOS have no Web Bluetooth. Detect capabilities; do not pretend.
6. **Privacy.** Photos stay on the device. No uploads, tracking or diagnostic transmission without explicit consent. Never store Wi-Fi passwords in plain text.
7. **No Fujifilm branding.** No logos or wordmark styling. Keep the "not affiliated with FUJIFILM" notice.
8. **No dead buttons.** Every link must resolve to a page. Every button must do something or be visibly disabled with a reason.

## SvelteKit 3 specifics (common mistakes)

- `$lib` does not exist. Use the `#lib` subpath import **with a `.js` extension**:
  `import { site } from '#lib/config.js';`
- `resolve()` from `$app/paths` takes **route IDs**, including groups:
  `resolve('/(app)/dashboard')` → `/dashboard`; with params: `resolve('/(app)/docs/[slug]', { slug })`. ESLint requires `resolve()` on internal links. `nav.ts` only accepts param-free routes (`StaticRoute`).
- Read the current URL with `page` from `$app/state`, not `$app/stores`.
- Svelte 5 runes only (`$state`, `$derived`, `$props`). No legacy `export let` or stores for new code.

## Project map

```
src/app.html                          viewport-fit=cover, manifest, apple-mobile-web-app meta (no static theme class)
src/routes/layout.css                 light (:root) + dark (.dark) tokens, utilities, motion + scroll animations
src/routes/+layout.svelte             root: ModeWatcher (light default), view transitions, progress bar, Toaster, SW registration
src/routes/+layout.ts                 prerender = true (adapter-static)
src/routes/+page.svelte               editorial landing page (fixed nav lives OUTSIDE the hero's stacking context)
src/routes/(app)/+layout.ts           ssr = false (app pages are client-only; docs re-enable ssr)
src/routes/(app)/<page>/+page.svelte  dashboard, connect, remote, transfer, library, diagnostics, settings
src/routes/(app)/docs/                docs index + [slug] articles (prerendered)
src/routes/offline/                   offline fallback served by the service worker
src/service-worker.ts                 cache via $app/manifest + version from $app/env ($service-worker does not exist in Kit 3)
src/lib/nav.ts                        the ONLY navigation config (bottom tab bar + "More" sheet)
src/lib/config.ts                     site name, version, githubUrl (empty = no link shown)
src/lib/types/camera.ts               CameraAdapter / ConnectionAdapter interfaces, UnsupportedError, TimeoutError
src/lib/services/camera/              MockCameraAdapter (simulation only) + exposure scales
src/lib/services/connection/          Wi-Fi (unsupported), Bluetooth (discovery only), Simulation adapters
src/lib/services/storage/             IndexedDB photo store + import (EXIF via exifr, thumbnails)
src/lib/services/diagnostics/         browser capability detection
src/lib/stores/                       settings, logs, connection manager, photos (runes classes)
src/lib/docs/                         markdown articles (articles/*.md) + renderer/search
src/lib/components/ui/                generated shadcn-svelte primitives — do not hand-edit unless necessary
src/lib/components/{layout,connection,gallery,camera,docs,landing}/
static/images/landing/                placeholder photos (see CREDITS.md)
```

To add a page: create `src/routes/(app)/<name>/+page.svelte` and add one entry to `navSections` in `src/lib/nav.ts`. At most 4 items may be `primary` (bottom bar); the test in `src/lib/nav.spec.ts` enforces this.

## Design rules

- Light mode is the default; dark is a toggle persisted by mode-watcher (localStorage `mode-watcher-mode`). Dark palette (tokens in `layout.css`): background `#101318`, surface/card `#181D25`, elevated `#222A35`, primary `#75A9F7`, success `#50C995`, warning `#EAB866`, danger `#ED7474`, text `#F5F7FA` / `#A5AFBE`.
- Use tokens (`bg-card`, `bg-elevated`, `text-muted-foreground`, `text-success`…), never raw hex in components.
- Mobile first, tested at 430×932 (iPhone 14 Pro Max). Touch targets ≥ 44px. Use `min-h-dvh`, and `pt-safe` / `pb-safe` for notch and home-indicator insets.
- App shell is the same on every screen size: sticky header, one `max-w-xl` column, bottom tab bar. No sidebar and no desktop-only (`lg:`/`xl:`) layouts in app pages. The `/dashboard` route is labeled "Home".
- Layout feel: pill nav items, blurred sticky header, rounded-2xl cards with subtle borders. The floating tab bar uses the `glass` / `glass-lens` utilities (iOS-style, user-requested); do not spread glass elsewhere (glass tabs were tried and rejected).
- Form controls: use `components/form/` (`Select`, `DatePicker`) and the shadcn `Input`, which share `controlCls`. No native `<select>` or `<input type="date">`. No heavy gradients or gratuitous animation. Theme changes go through `withThemeTransition()` (crossfade). Respect `prefers-reduced-motion`.

## Build and deploy

- `adapter-static` with `fallback: '404.html'`; output goes to `build/`. Deploy it to any static HTTPS host (HTTPS is required for the service worker and Web Bluetooth).
- ESLint relaxations (see `eslint.config.js`): `require-await` off (async interfaces), `no-unsafe-*` off in `.svelte` files (svelte-check covers them), `no-navigation-without-resolve` off in `components/ui/**`.

## Camera integration status

- Fujifilm Wi-Fi uses a proprietary PTP/IP variant over raw TCP (port 55740). Browsers cannot open raw TCP, so there is **no real camera adapter**. Wi-Fi methods report "Requires Camera Integration".
- USB: `bridge/usb-bridge.ts` (Node, gphoto2) serves the camera card on 127.0.0.1:5180; `UsbConnectionAdapter` + `UsbCamera` use it. One-tap connect = `connection.connect('usb')`. The Vite plugin in `vite.config.ts` starts the bridge. `--list-files` numbers files globally; `--get-file` wants the per-folder index (see `bridge/gphoto-list.ts`). PTP I/O errors are cleared with `gphoto2 --reset`.
- Bluetooth: `src/lib/services/camera/fujifilm-ble.ts` is a real, experimental shutter/focus remote ported from furble (MIT, gkoh/furble `lib/furble/Fujifilm*.cpp`). Keep every UUID/byte traceable to that source.
- Camera Wi-Fi on demand: `FujifilmBleCamera.startWifi()` asks the camera over Bluetooth to start its access point and reads SSID/password (ported from libfuji `lib/bluetooth.c`, MIT). It writes `03 00` (InCameraViewing) to `600655e6`; `04 00` (RemoteShooting) makes the camera ignore the init (fuji-bridge `docs/DEVELOPMENT.md`, MIT). Never store that password. Bluetooth stays connected while Wi-Fi runs: Wi-Fi goes through direct bridge calls, not `connection.connect('wifi-direct')`. libgphoto2's `Fuji X (WLAN)` driver failed against an X-T30 III (timeouts/resets), so it is not used.
- Wi-Fi bridge (experimental; verified on an X-T30 III): `bridge/fuji-ptpip.ts` ports libfuji's session (USB-style containers over TCP, libpict `PTP_IP_USB`; XApp gallery flow; GetPartialObject download). `/wifi/join` (macOS `networksetup`, `FUJIFILM-` SSIDs only, password never logged) → `/wifi/connect` → `/wifi/leave` (forgets the camera network). The client logs a hex trace with a `[wifi]` prefix to the bridge's stdout.
  - The Wi-Fi client name must equal the Bluetooth identity (`bleIdentity()`), or the camera keeps waiting. The camera often drops the first init: `connect()` retries on a fresh socket.
  - `/wifi/connect` is single-flight; concurrent connects tear each other's sockets down.
  - GetThumb hangs unless an uncached GetObjectInfo comes first. Over Wi-Fi `/thumb` fetches one thumbnail per request.
  - The viewer preview is the camera's own resized copy (`getResized`, D22E/D227/D226, fuji-bridge). Thumbnail and resized copy are never rotated and carry no orientation tag: the bridge reads the original's first 4 KB (`jpegOrientation`) and turns them with `sips -r`.
  - Remote mode (`/wifi/remote`, `/wifi/liveview` MJPEG, `/wifi/capture`, `/wifi/step`, `/wifi/iso`; UI `WifiRemote.svelte`): libfuji `fuji_config_liveview` plus fuji-cam-wifi-tool (public domain) property codes. Live view (port 55742) and OpenCapture are verified; capture, steps and ISO set are not yet. `/photos` and `/thumb` return 409 while remote mode is on.
  - Restarting the bridge ends the session and the camera closes its access point: turn camera Wi-Fi on again.
- A future real Wi-Fi adapter needs a native bridge or local companion service. A Rust backend was deliberately not added: it has nothing to do until such a bridge exists.
- References: libfuji, fudge (petabyt), ptp-ip (malc0mn), fuji-cam-wifi-tool (hkr).

## Roadmap

All five phases are done: app shell, connection wizard + mock adapter + diagnostics, transfer/library/viewer (IndexedDB), remote UI in Simulation Mode, docs (14 articles), settings, PWA and tests.
