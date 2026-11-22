# Sentinel

**Evidence. Accounted for.**

Sentinel is an incident-integrity and evidence-custody app. This repository holds the **interactive front-end prototype**: React + TypeScript, mobile-first, built for offline-first field use in South Africa. A Solana/Anchor back end is planned but **not part of this repo yet**.

## What is real and what is simulated

| Area | Status |
| --- | --- |
| UI, navigation, themes (dark, light, system), accessibility settings | Real |
| SHA-256 hashing of files you pick (Verify tab, Create incident, Add evidence) | Real, calculated in your browser |
| Image and video previews of picked files | Real, never alters the original |
| Incidents, evidence, transfers, people | Mock data in `src/data.ts`, held in memory (lost on reload) |
| Server sync, offline queue | Simulated |
| Wallet connection (Phantom, Solflare, Backpack) | Simulated, no wallet is contacted |
| Registration on Solana, receipts, custody transfers | Simulated. No transaction is ever sent and there are no real signatures or explorer links |
| Read aloud and voice input | Not built. Shown as "Planned" in the Accessibility screen |

Anything simulated is labelled "(simulated)" in the interface. The app never claims "confirmed on-chain".

## Getting started

Requirements: Node.js 18 or newer.

```bash
npm install
npm run dev        # builds and serves http://localhost:5173 (refresh after saving)
```

Other scripts:

```bash
npm run build      # writes a single self-contained dist.html
npm run typecheck  # TypeScript check, no output files
```

`dist.html` is one file with the JS and CSS inlined. You can open it directly in a browser or host it anywhere static. Fonts (Manrope and IBM Plex Mono) load from Google Fonts, so they need an internet connection. Without it the app falls back to system fonts.

Useful deep links (add to the URL): `#home`, `#incidents`, `#incident`, `#evidence`, `#timeline`, `#verify`, `#profile`, `#accessibility`, `#create`, `#addevidence`, `#transfers`, `#wallet`, `#design-system`.

## Project structure

```
src/
  main.tsx        entry point
  App.tsx         app shell, navigation stack, sheets, simulated sync and registration
  screens.tsx     Home, Incidents, incident detail, Evidence, Timeline, Verify, Profile, Design system
  create.tsx      Create incident wizard
  addev.tsx       Add evidence flow
  attach.tsx      shared file picking and hashing
  register.tsx    simulated evidence registration sheet
  transfers.tsx   custody transfers screen and request/accept/reject/cancel sheet
  wallet.tsx      simulated wallet connection
  a11y.tsx        accessibility and theme settings, persisted in localStorage
  splash.tsx      animated wave field on the welcome screen (canvas)
  wave.tsx        ambient wave on Home
  logos.tsx       Sentinel logo and loader
  ui.tsx          shared components
  icons.tsx       icon set
  data.ts         types, mock data and helper functions
  nav.ts          navigation types
  styles.css      design tokens, themes and all styles
build.mjs         bundles everything into dist.html with esbuild
dev.mjs           small dev server (no extra dependencies)
```

## Design notes

- Palette: graphite surfaces with a vibrant semantic status palette (sage = completed, steel = information, amber = pending, red = failed or urgent). Colour is never the only signal, every status also has a word or symbol.
- All sizes are in `rem`, so the Text size setting scales the whole interface.
- Accessibility settings (text size, high contrast, reduce motion, theme) apply through `data-*` attributes on `<html>` and persist in `localStorage`.
- Time is shown in South Africa Standard Time (UTC+2). The mock data uses a fixed "now" so sample screens stay consistent.

## Roadmap

1. Offline sync behaviour: visible queue with retry, failure and conflict states
2. Tablet and desktop layouts
3. Real back end and Solana/Anchor program for registration and custody transfer
4. Read aloud and voice input
5. Test suite and CI

## Licence

No licence has been chosen yet. Until one is added, all rights are reserved by the author.
