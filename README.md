# FujiConnect

**A fast, private, mobile-first companion web app for Fujifilm cameras.**  
Browse and import photos from your camera, trigger the shutter over Bluetooth, manage a private on-device photo library with EXIF inspection, and explore remote shooting controls — all from a clean, installable PWA.

> **Disclaimer:** FujiConnect is an independent open-source project. It is **not affiliated with, endorsed by, or sponsored by FUJIFILM Corporation**.

![FujiConnect Landing Page](docs/screenshots/landing.png)

---

## Screenshots

Designed mobile-first (tested at 430×932) with light and dark themes, a blurred sticky header, and a floating bottom tab bar.

|                 Home (Dashboard)                  |                Connection Wizard                |
| :-----------------------------------------------: | :---------------------------------------------: |
| ![Home Dashboard](docs/screenshots/dashboard.png) | ![Connect Wizard](docs/screenshots/connect.png) |

|        Remote Control (Simulation Mode)        |            On-Device Photo Library             |
| :--------------------------------------------: | :--------------------------------------------: |
| ![Remote Control](docs/screenshots/remote.png) | ![Photo Library](docs/screenshots/library.png) |

---

## Features

- **USB Photo Transfer (Computer):** Connect your camera in card-reader / file mode over USB via the local Node.js bridge (`gphoto2`) to browse thumbnails, preview, and import full-resolution or compressed JPEGs.
- **Bluetooth Shutter & Wi-Fi Handover (Experimental):** Pair with Fujifilm cameras via Web Bluetooth (Chrome/Edge on desktop and Android) to fire the shutter, half-press focus, and wake the camera's Wi-Fi access point (ported from [furble](https://github.com/gkoh/furble) and [libfuji](https://github.com/petabyt/libfuji)).
- **Wi-Fi PTP/IP Bridge (Experimental):** Local Node.js PTP/IP client (`192.168.0.1:55740`) for newer XApp-protocol cameras, with one-click macOS Wi-Fi join from the bridge.
- **Private On-Device Library:** Photos stay in your browser's IndexedDB — no cloud uploads, no tracking, no analytics. Includes EXIF metadata parsing (`exifr`), zoomable viewer, share, and download.
- **Simulation Mode:** Explore the full remote-shooting UI (live view, ISO, shutter speed, aperture, exposure compensation, film simulation) safely without a camera attached.
- **Built-in Docs & Diagnostics:** 14 searchable help articles, browser capability checks, live connection logs, and offline PWA support.

---

## Connection Support Matrix

| Feature                        | USB (`pnpm bridge`)   | Bluetooth (Web Bluetooth) | Wi-Fi Direct (`pnpm bridge`) | Simulation Mode |
| ------------------------------ | --------------------- | ------------------------- | ---------------------------- | --------------- |
| **Browse & Import Photos**     | Yes                   | No (protocol limit)       | Experimental (XApp PTP/IP)   | Simulated       |
| **Shutter / Focus Release**    | No (card-reader mode) | Yes (Chrome/Edge)         | Planned                      | Simulated       |
| **Wake Camera Wi-Fi AP**       | —                     | Yes                       | —                            | —               |
| **Live View & Exposure Dials** | No                    | No                        | Planned                      | Simulated       |
| **iPhone / iPad Safari**       | No (no local bridge)  | No (no Web Bluetooth)     | No (no raw TCP in browser)   | Yes             |

---

## Getting Started

### Prerequisites

- **Node.js 24+** and **pnpm 11+**
- **gphoto2** (only needed for USB photo transfer on macOS/Linux):
  ```bash
  brew install gphoto2
  ```

### Install & Run

```bash
git clone <your-repo-url>
cd fujifilm-remote
pnpm install
pnpm dev
```

Open **<http://localhost:5173>** in your browser (`pnpm dev` also starts the local bridge on `127.0.0.1:5180`).

### Connecting a Camera

- **USB:** Set your camera's USB / PC connection mode to **Card Reader**, plug it in, and tap **Connect** → **USB cable**.
- **Bluetooth + Wi-Fi:** Open FujiConnect in **Chrome or Edge**, go to **Connect → Bluetooth**, scan and pair your camera. Once connected, open **Remote** and use **Turn on camera Wi-Fi** → **Join Wi-Fi & Connect** (macOS with local bridge running).
- **iPhone Preview (LAN):** Run `pnpm dev --host` and open the printed `http://<your-ip>:5173` URL in Safari on the same network.

### Production Build

```bash
pnpm build      # outputs static site to build/
pnpm preview    # serves production build at http://localhost:4173
```

---

## Everyday Commands

| Command       | Purpose                                   |
| ------------- | ----------------------------------------- |
| `pnpm dev`    | Start SvelteKit dev server + local bridge |
| `pnpm bridge` | Run the local USB/Wi-Fi bridge standalone |
| `pnpm format` | Auto-format with Prettier                 |
| `pnpm check`  | Run `svelte-check` and TypeScript checks  |
| `pnpm lint`   | Run Prettier check and ESLint             |
| `pnpm test`   | Run Vitest unit tests                     |
| `pnpm build`  | Build static production bundle            |

Before committing:

```bash
pnpm format && pnpm check && pnpm lint && pnpm test && pnpm build
```

---

## Tech Stack

- **Framework:** SvelteKit 3 (`adapter-static`) · Svelte 5 (runes) · TypeScript · Vite
- **UI:** Tailwind CSS 4 · shadcn-svelte · Lucide Icons · Geist + Playfair Display · mode-watcher
- **Storage & Media:** IndexedDB · `exifr` (EXIF parsing) · Zod · Service Worker (PWA)
- **Local Bridge:** Node.js HTTP + raw TCP (`net.Socket`) + `gphoto2` + macOS `sips`
- **Tooling:** Vitest · ESLint · Prettier

---

## Project Structure

```
bridge/                      Local Node.js bridge (USB gphoto2 + Fuji Wi-Fi PTP/IP)
docs/screenshots/            Screenshots used in this README
src/
  app.html                   Document shell and safe-area viewport
  service-worker.ts          Offline PWA caching
  lib/
    nav.ts                   Bottom tab bar + "More" sheet navigation
    types/camera.ts          CameraAdapter & ConnectionAdapter interfaces
    services/
      camera/                Ble, Usb, and Mock camera adapters + bridge client
      connection/            Connection adapters (USB, Wi-Fi, Bluetooth, Simulation)
      storage/               IndexedDB photo store & EXIF importer
      diagnostics/           Browser capability detection
    stores/                  Svelte 5 rune stores (connection, photos, logs, settings)
    docs/articles/           14 in-app Markdown documentation articles
    components/              UI primitives, layout, connection, gallery, camera, landing
  routes/
    +page.svelte             Editorial landing page
    (app)/                   App shell: dashboard, connect, remote, transfer,
                             library, diagnostics, docs, settings
```

---

## Credits & Protocol References

- **[gkoh/furble](https://github.com/gkoh/furble)** (MIT) — Fujifilm BLE pairing and shutter protocol
- **[petabyt/libfuji](https://github.com/petabyt/libfuji)** & **[petabyt/fudge](https://github.com/petabyt/fudge)** (MIT) — Fujifilm BLE-to-Wi-Fi handover and XApp PTP/IP flow
- **[petabyt/libpict](https://github.com/petabyt/libpict)** — PTP/IP packet framing
- **[gphoto2](https://github.com/gphoto/gphoto2)** — USB camera card-reader access

Contributors and AI agents: please read [AGENTS.md](AGENTS.md) before making changes.
