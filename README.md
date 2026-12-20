# Client Ledger (v1.8.13)

Studio client database with HoneyBook CRM spreadsheet parsing, targeted field search and date range filters, bulk selection actions, interactive Google Maps client atlas, Modeling List planning, past-shoot gallery covers plus automatic Pinterest and Instagram previews, shareable JPEG client card exports, universal interface scaling, and cross-device Google Drive catalog sync.

## Hosting on a NAS with Docker Compose (Port 6464)

The repository includes a multi-stage `Dockerfile`, `.dockerignore`, and `docker-compose.yml` that pulls directly from GitHub (`main`), builds the production app, and serves on port `6464`:

```yaml
services:
  client-ledger:
    build:
      context: https://github.com/yannym/client-ledger.git#main
      dockerfile: Dockerfile
      args:
        VITE_GOOGLE_MAPS_API_KEY: "${VITE_GOOGLE_MAPS_API_KEY:-}"
    container_name: client-ledger
    restart: unless-stopped
    ports:
      - "6464:6464"
    environment:
      NODE_ENV: production
      PORT: "6464"
      GEMINI_API_KEY: "${GEMINI_API_KEY:-}"
```

- Paste this into Portainer, Dockge, Synology Container Manager, Unraid, TrueNAS, or a standalone `docker-compose.yml` file and deploy (or run `docker compose up -d --build`).
- To pull updates later, run `docker compose build --no-cache && docker compose up -d`.
- Optional: place a `.env` file beside the YAML to pass `VITE_GOOGLE_MAPS_API_KEY` (Client Map) or `GEMINI_API_KEY` (fallback search).
- For Google Drive Sync on your NAS, add your NAS hostname/domain under **Firebase Console → Authentication → Settings → Authorized domains** (HTTPS via a reverse proxy or Tailscale is recommended if your browser blocks OAuth popups on plain HTTP).

## Hosting on GitHub Pages

This repository includes `.github/workflows/deploy.yml` configured to build `dist/` with relative asset paths (`base: './'`) and publish automatically to GitHub Pages.

1. Push this repository to GitHub on `main` (or `master`). *(Note: GitHub Pages requires a **Public** repository on free GitHub accounts.)*
2. Open your repository **Settings → Pages**, and under **Build and deployment → Source**, select **GitHub Actions** (if this isn't enabled first, the workflow will fail with `Get Pages site failed / Not Found`).
3. Re-run the **Actions** workflow if the initial push ran before Pages was enabled.
4. *(Optional, for Client Map)* Add a repository secret under **Settings → Secrets and variables → Actions** named `VITE_GOOGLE_MAPS_API_KEY` with your Google Maps Platform browser key.
5. *(For Google Sign-In & Drive Sync on GitHub Pages)* Open **Firebase Console → Authentication → Settings → Authorized domains** for your project and add your GitHub Pages hostname (e.g. `yourusername.github.io`).

## Syncing Your Catalog Across Devices

- Click **Drive Sync** in the top bar and click **Sign in with Google**.
- Your catalog is saved as `Client Ledger Catalog.json` in your Google Drive.
- On a new phone, tablet, or browser with no local edits yet, signing in automatically pulls your Drive catalog. You can also choose **Pull from Drive**, **Merge Both**, **Save to Drive**, or download/restore a portable `.json` backup at any time.

## Refreshing Source Data (Gmail → Google Action → Drive)

1. **Pull new HoneyBook emails from Gmail:** Open your Inquiries Google Sheet in Drive (or `script.google.com`) and run your Gmail → Sheets Google Apps Script action. It scans HoneyBook inquiry emails by `messageId`, skips previously logged messages, and appends new rows into the **`Inquiries`** tab (`messageId,receivedAt,honeybookUrl,clientName,partnerName,instagram,email,phone,sessionType,whatStoodOut,referralSource,desiredDate,location,budget,planner,pinterest,message`).
2. **Load the updated sheet:** Export **File → Download → `.xlsx`** (or `.csv`) from Google Sheets and upload it under **HoneyBook Import**. Previously imported rows are marked **Already in ledger** and left unchecked so edits, map pins, and gallery covers stay intact. *(A copyable header row and starter Apps Script are also built into **HoneyBook Import**.)*
3. **Sync to Google Drive:** Open **Drive Sync** in the top bar and click **Save to Drive** so `Client Ledger Catalog.json` updates across all devices.

## Changelog

### v1.8.13 — 2026-12-20 (Quick Client Actions, Live Status Counts & Code Cleanup)
- Added inline status switching, **Previous / Next** client buttons with position indicator, clickable `#tag` filter chips, and one-click Copy buttons for phone, email, Instagram handle, and inquiry notes right inside the client details card.
- Added live matching counts inside the Search & Filter status tabs, made the **Clients** summary counts (`total`, `inquiries`, `booked`, `mapped`) clickable quick-filters / Map shortcut, and guarded **Export** when no clients match.
- Shared clipboard helper with plain-HTTP fallback for NAS LAN access, consolidated duplicate staged image retry components, and cleaned up delete-dialog effect dependencies.

### v1.8.12 — 2026-12-20 (NAS Docker & Compose Setup)
- Added a multi-stage `Dockerfile`, `.dockerignore`, and `docker-compose.yml` to build directly from `https://github.com/yannym/client-ledger.git#main` and host on port `6464`.
- Added copyable Docker Compose YAML and NAS update instructions inside the info (`i`) window.

### v1.8.11 — 2026-12-16 (Profile Metadata Search & State / City Alias Matching)
- Search now indexes pulled profile info on each client—including Instagram display names and bios, Pinterest board titles, and past shoot gallery titles—with a dedicated **Profile / IG Bio** scope in the search bar.
- Added bidirectional US state, city, and region alias matching (e.g., `NY` / `NYC` ↔ `New York` / `Brooklyn` / `Manhattan`, `CA` ↔ `California` / `Los Angeles` / `San Francisco` / `Big Sur`) with strict code boundaries to prevent false substring matches.

### v1.8.10 — 2026-12-16 (Gmail-to-Drive Refresh Guide & Sub-100% Scaling Viewport Fix)
- Added step-by-step instructions in **HoneyBook Import** and **Drive Sync** for refreshing source data from Gmail via Google Apps Script into Drive, with copyable 17-column headers and a starter script.
- Anchored the bottom **Search & Filter** dock flush to the bottom of the screen across all scale settings and expanded client card and list real estate when scaling below `100%`.

### v1.8.9 — 2026-12-15 (Public Instagram Profile Photo Pulling & Auto-Refresh Fix)
- Added public Instagram profile photo and bio lookup for accounts without Threads profiles and prevented static fallback icons from cutting off preview retries.
- Detected expired Instagram CDN image signatures and failed avatar loads so stale profile photos automatically refresh instead of staying blank.

### v1.8.8 — 2026-12-15 (Universal Interface Scale Slider & UI Polish)
- Added a universal **Interface Scale** slider in the top utility bar (`80%`–`125%`, step/preset controls, and one-click reset) persisted in `localStorage` and applied pre-paint to prevent flicker.
- Scaled typography, buttons, tables, icons, and resizable panel dimensions harmoniously across Directory, Modeling List, Client Map, and HoneyBook Import.
- Polished header button height alignment, keyboard focus outlines across tables and notes, delete modal backdrops, map geocoding completion feedback, and toast notifications.

### v1.8.7 — 2026-12-15 (Pic-Time Cover Auto-Pull & Possible Referral Inquiry Filter)
- Fixed Pic-Time gallery cover resolution across shortlinks, trailing-slash URLs, and login-redirected links while preserving working share URLs and adding proxy image fallbacks.
- Added automatic cover pulling when a client has a Past Shoot gallery URL without a cover image, plus an inline cover thumbnail inside Client Details.
- Added a **Possible Referral** filter toggle in the Search & Filter dock to display only inquiries mentioning a potential referrer name, with stricter name detection that excludes client, partner, and location names.

### v1.8.6 — 2026-12-14 (Pic-Time Gallery Link Fix & Automated Inquiry Referral Detection)
- Fixed Pic-Time gallery shortlink resolution (such as `galleries.mishchukphoto.com/...`) by cleaning resolved URLs to strip temporary login tokens and retain permanent gallery links.
- Added an intelligent referral-detection algorithm that inspects inquiry notes for referrer names (excluding client and partner names) and provides one-click apply suggestions.
- Enhanced client modal and detail panel UI to seamlessly surface and apply detected inquiry referrers.

### v1.8.5 — 2026-12-02 (iMessage-Style Pinterest Board Link Previews)
- Upgraded Pinterest preview fetching to follow `pin.it` multi-hop shortlinks, invite-code boards, board sections, and profiles via OpenGraph, oEmbed, and multi-User-Agent retries.
- Cleared stale empty gallery caches, improved Pinterest URL extraction during HoneyBook imports, and added proxy image fallbacks inside Client Details.
- Cleaned up SEO board titles and deduplicated moodboard pins by image hash.

### v1.8.4 — 2026-12-02 (Codebase Cleanup & Modular Refactor)
- Removed orphaned screenshot assets, unused dependencies, dead exports, and legacy Instagram feed fields across the client and server.
- Consolidated shared list filtering, keyboard navigation, multi-select state, CSV export, and file download helpers into reusable modules.
- Deduplicated server-side HTML metadata parsing across Instagram, Threads, and Wayback preview lookups with stricter TypeScript typing.

### v1.8.3 — 2026-12-02 (Google Search Grounding for Instagram & Pinterest Previews)
- Connected Gemini with live **Google Search Grounding** to reliably look up public Instagram profiles, display names, bios, avatars, and Pinterest board aesthetics.
- Resolves client handles and Pinterest moodboards successfully even when direct platform scraping or API endpoints hit bot blocks.

### v1.8.2 — 2026-12-02 (Pinterest Board Fetch Fix & Streamlined Instagram Avatars)
- Fixed an infinite loading spinner on **Pinterest Aesthetic** cards triggered when background client updates occurred mid-fetch.
- Upgraded Pinterest board pulling to parse full 2 MB board responses plus Pinterest `BoardResource` pins and filter out default CSS sprite icons.
- Streamlined Instagram previews to focus cleanly on the client's profile picture, display name, and bio without feed photo grids.

### v1.8.1 — 2026-12-02 (Reliable Instagram Previews via Meta Threads & Web Archives)
- Bypassed Instagram login walls on cloud & static hosting by automatically resolving matching public avatars, display names, bios, and feed photos via Meta Threads and Internet Archive snapshots.
- Auto-retried previously empty Instagram previews once per session and added a one-click **Google** lookup link next to each profile card.

### v1.8.0 — 2026-12-02 (Instagram Profile & Feed Previews)
- Added automatic **Instagram Preview** fetching for every client with an Instagram handle, displaying profile avatar, name, bio snippet, and recent feed thumbnails inside Client Details with lightbox zoom and refresh.
- Included Instagram profile avatars and feed thumbnails inside exported **Share Card** JPEG graphics.
- Added CORP-safe Instagram CDN image proxying and static GitHub Pages fallbacks for reliable profile and grid loading.

### v1.7.0 — 2026-12-02 (Pinterest Aesthetic Previews & Shareable JPEG Client Cards)
- Added automatic **Pinterest Aesthetic** board previews for every client with a Pinterest URL, shown in a large expandable visual panel inside Client Details.
- Added a **Share Card** button that downloads a clean, high-resolution `.jpg` client summary graphic (ready for vendors, clients, or coworkers) including Past Shoot gallery covers and Pinterest board previews.
- Added a secure image proxy and CORS-safe image rendering pipeline for reliable JPEG exports.

### v1.6.1 — 2026-12-02 (Studio Monogram Favicon)
- Added the custom MP studio monogram logo as the browser favicon and Apple Touch Icon.

### v1.6.0 — 2026-12-02 (Version History & GitHub Changelog)
- Added an info (`i`) button next to **Drive Sync** opening an in-app **Version History** window with the current version badge and revision log.
- Added synchronized semantic versioning and changelog documentation to `README.md`.

### v1.5.0 — 2026-12-02 (Targeted Search, Date Ranges & Bulk Tools)
- Added field-scoped search (**Email Only**, **Phone Only**, **Venue / Location**, **Inquiry Notes**, **Name / Partner**, **Tags Only**, **Instagram Only**, or **All Fields**).
- Added Inquired Date and Session Date filters (**Past 7 Days**, **Past 30 Days**, **Past 3 / 6 / 12 Months**, specific year presets like **2024 Only**, **Older Than Date**, **After Date**, and **Custom Date Range**).
- Added multi-select checkboxes (including `Shift+Click` range selection and Select All) with a Bulk Actions Bar to **Mark Booked**, change status, add or remove tags, export selected CSV, or bulk delete with confirmation.

### v1.4.0 — 2026-11-30 (Client Ledger Rebrand, Google Drive Sync & GitHub Pages)
- Named the app **Client Ledger** and cleaned up light/dark theme switching transitions.
- Added Google Sign-In & Drive Sync (`Client Ledger Catalog.json`) plus portable `.json` backup export/restore.
- Added GitHub Actions Pages workflow and relative bundle configuration.

### v1.3.0 — 2026-11-29 (Modeling List & Past Shoot Gallery Covers)
- Added the **Modeling List** tab for `Potential Model Couple` prospects with inline future shoot concept, location, pricing, and extra notes.
- Added past shoot gallery links that pull unique cover photos onto client detail cards and thumbnails.
- Strengthened panel borders and elevation shadows across the UI.

### v1.2.0 — 2026-11-28 (HoneyBook Styling, Mobile Redesign & Map Quick-Jump)
- Restyled the workspace to match HoneyBook's light UI with a dark mode toggle.
- Rebuilt mobile layouts to be list-first with a collapsible sticky bottom search & filter dock and full-screen detail sheet.
- Removed the 50-row mobile spreadsheet cap and added double-click from **Client Map** pins or rows to open the client in the Directory.

### v1.1.0 — 2026-11-27 (HoneyBook Import, Resizable Panels & Keyboard Controls)
- Added `.xlsx` / `.csv` HoneyBook `Inquiries` tab import with duplicate detection.
- Added top-mounted resizable details card with bounded scrollable notes, `X` delete buttons, and full keyboard controls.

### v1.0.0 — 2026-11-26 (Initial Client Ledger & Map Launch)
- Launched Client Directory, manual client modal, CSV export, and interactive Google Maps client atlas.

## Local Development & Rebuilding on Mac

Running Client Ledger locally on your Mac runs the full Express backend (`server.ts`) so Instagram profile photos, bios, Pinterest moodboards, Pic-Time covers, and image proxying work without static-hosting rate limits.

### 1. First-Time Setup

```bash
git clone https://github.com/yannym/client-ledger.git
cd client-ledger
npm install
```

If `npm` prints an `install-scripts` / `allowScripts` warning for `esbuild`, approve and rebuild it so Vite and `tsx` have the native macOS binary:

```bash
npm install-scripts approve esbuild
npm rebuild esbuild
```

*(Optional)* Create a `.env` file in the project root if you want interactive **Client Map** pins or the **Gemini Search Grounding** fallback:

```env
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
GEMINI_API_KEY=your_gemini_api_key
```

### 2. Pull the Latest Source from GitHub & Rebuild with npm

Whenever updates are pushed to GitHub:

```bash
cd client-ledger
git pull origin main
npm install
npm run build
```

*(If Git warns about local uncommitted edits when pulling, run `git pull --rebase --autostash origin main` instead.)*

### 3. Start & Open in Browser

- **Development server (recommended for quick local use):**
  ```bash
  npm run dev
  ```
- **Built production server:**
  ```bash
  NODE_ENV=production npx tsx server.ts
  ```
  *(If you use a `.env` file for `GEMINI_API_KEY`, run `NODE_ENV=production npx tsx --env-file=.env server.ts`.)*

Open **`http://localhost:3000`** in Chrome or Safari *(always use `localhost` rather than `0.0.0.0` so Google Sign-In / Drive Sync works without extra domain setup)*.

