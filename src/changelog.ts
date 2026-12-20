export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: string[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: '1.8.13',
    date: '2026-12-20',
    title: 'Quick Client Actions, Live Status Counts & Code Cleanup',
    changes: [
      'Added inline status switching, Previous / Next client stepping controls (with position counter), clickable #tag filter chips, and one-click Copy buttons for phone, email, Instagram handle, and inquiry notes directly inside the client details card.',
      'Added live matching counts inside the Search & Filter status tabs, made the Clients summary counts (total, inquiries, booked, mapped) clickable quick-filters / Map shortcut, and disabled Export CSV when zero rows match.',
      'Extracted a shared clipboard helper with plain-HTTP fallback (so copy buttons work on local NAS URLs too), consolidated duplicate staged image loaders inside ClientDetailPanel, removed a redundant Fragment wrapper, and cleaned up delete-dialog keyboard effect dependencies.'
    ]
  },
  {
    version: '1.8.12',
    date: '2026-12-20',
    title: 'NAS Docker & Compose Setup (Port 6464)',
    changes: [
      'Added a multi-stage production Dockerfile, .dockerignore, and docker-compose.yml that pulls directly from github.com/yannym/client-ledger (main), bundles the Express proxy server and Vite frontend, and serves on port 6464.',
      'Added a collapsible Host on NAS with Docker Compose section inside the info (i) window with one-click copyable YAML, update command, and optional environment variable / Firebase Authorized Domains tips.'
    ]
  },
  {
    version: '1.8.11',
    date: '2026-12-16',
    title: 'Profile Metadata Search & State / City Alias Matching',
    changes: [
      'Expanded search across pulled client profile metadata—including Instagram display names and bios, Pinterest board titles, and past shoot gallery titles—across All Fields, Venue / Location, Instagram Only, and a new Profile / IG Bio scope.',
      'Added bidirectional state, city, and region alias matching (such as NY / NYC ↔ New York / Brooklyn / Manhattan and CA ↔ California / Los Angeles / San Francisco / Big Sur) so searching either an abbreviation or full name surfaces matching clients.',
      'Added strict boundary matching for state and regional codes so queries like NY or LA do not falsely match unrelated names or venue words.'
    ]
  },
  {
    version: '1.8.10',
    date: '2026-12-16',
    title: 'Gmail-to-Drive Refresh Guide & Sub-100% Scaling Viewport Fix',
    changes: [
      'Added step-by-step instructions in HoneyBook Import and Drive Sync for refreshing source inquiries from Gmail via the Google Apps Script action into Google Drive, including copyable 17-column headers and a starter script.',
      'Pinned the bottom Search & Filter dock flush to the bottom edge of the viewport at all interface scales so lowering scale below 100% never leaves dead space below the search bar.',
      'Expanded the client details card and dynamically sized desktop client list tables to fill unlocked vertical real estate when scaling below 100%.'
    ]
  },
  {
    version: '1.8.9',
    date: '2026-12-15',
    title: 'Public Instagram Profile Photo Pulling & Auto-Refresh Fix',
    changes: [
      'Added reliable public Instagram profile photo and bio lookup for accounts without Threads profiles, and prevented static fallback icons from short-circuiting preview retries.',
      'Detected expired signed Instagram CDN image timestamps (oe=) and permanently failed avatar URLs so expired or missing profile photos automatically refresh instead of staying blank.',
      'Disabled HTTP caching on empty profile responses, bumped the local Instagram cache, and added a direct browser fallback stage alongside the image proxy.'
    ]
  },
  {
    version: '1.8.8',
    date: '2026-12-15',
    title: 'Universal Interface Scale Slider & UI Polish',
    changes: [
      'Added a universal Interface Scale control in the top bar (80%–125% in 5% steps, quick presets, and one-click reset) persisted across sessions and applied before first paint with zero layout flicker.',
      'Scaled typography, panels, tables, icons, and resizable split containers proportionally without distorting interactive Google Maps coordinates or mobile layouts.',
      'Polished header button alignment, keyboard row/notes focus rings, toast notifications, delete confirmation backdrops, map pinning status feedback, and version metadata styling.'
    ]
  },
  {
    version: '1.8.7',
    date: '2026-12-15',
    title: 'Pic-Time Cover Auto-Pull & Possible Referral Inquiry Filter',
    changes: [
      'Fixed Pic-Time gallery cover resolution across shortlinks, trailing-slash links, and token redirects while preserving working share URLs and adding multi-stage image proxy fallbacks.',
      'Added automatic background and detail-panel cover pulling whenever a client has a past shoot gallery URL without a cached cover image, plus an inline thumbnail preview.',
      'Added a Possible Referral filter toggle with match counts in the Search & Filter dock and strengthened referral name detection to ignore non-name words, client/partner names, and locations.'
    ]
  },
  {
    version: '1.8.6',
    date: '2026-12-14',
    title: 'Pic-Time Gallery Link Fix & Automated Inquiry Referral Detection',
    changes: [
      'Fixed Pic-Time gallery shortlink resolution (such as galleries.mishchukphoto.com/...) by cleaning resolved URLs to strip temporary login tokens and retain permanent gallery links.',
      'Added an intelligent referral-detection algorithm that inspects inquiry notes for referrer names (excluding client and partner names) and provides one-click apply suggestions.',
      'Enhanced client modal and detail panel UI to seamlessly surface and apply detected inquiry referrers.'
    ]
  },
  {
    version: '1.8.5',
    date: '2026-12-02',
    title: 'iMessage-Style Pinterest Board Link Previews',
    changes: [
      'Upgraded Pinterest preview resolution to follow pin.it multi-hop shortlinks, invite-code boards, and profile boards via OpenGraph, oEmbed, and multi-User-Agent retries.',
      'Cleared stale empty gallery cache entries, improved bare/share-sheet Pinterest URL extraction on HoneyBook imports, and added proxy fallbacks for Pinterest board images.',
      'Cleaned up SEO board titles and deduplicated preview thumbnails by image hash so every moodboard tile shows unique high-resolution pins.'
    ]
  },
  {
    version: '1.8.4',
    date: '2026-12-02',
    title: 'Codebase Cleanup & Modular Refactor',
    changes: [
      'Removed orphaned screenshot assets, unused packages, dead exports, and legacy Instagram feed fields across the client and server.',
      'Consolidated shared list filtering, keyboard navigation, multi-select state, CSV export, and blob download helpers into reusable modules.',
      'Deduplicated server-side HTML metadata extraction across Instagram, Threads, and Wayback preview lookups with stricter TypeScript typing.'
    ]
  },
  {
    version: '1.8.3',
    date: '2026-12-02',
    title: 'Google Search Grounding for Instagram & Pinterest Previews',
    changes: [
      'Connected Gemini with live Google Search Grounding to reliably lookup public Instagram profiles, display names, bios, avatars, and Pinterest board aesthetics.',
      'Ensures every client handle and Pinterest board resolves successfully even when direct platform scraping or API endpoints hit bot blocks.'
    ]
  },
  {
    version: '1.8.2',
    date: '2026-12-02',
    title: 'Pinterest Board Fetch Fix & Streamlined Instagram Avatars',
    changes: [
      'Fixed an infinite loading spinner on Pinterest Moodboard cards caused by background state refreshes interrupting in-flight fetches.',
      'Upgraded Pinterest board fetching to read full 2 MB board payloads plus Pinterest BoardResource API pins while filtering out default CSS sprite icons.',
      'Streamlined Instagram previews to focus strictly on profile picture, display name, and bio without pulling feed grids.'
    ]
  },
  {
    version: '1.8.1',
    date: '2026-12-02',
    title: 'Reliable Instagram Previews via Meta Threads & Web Archives',
    changes: [
      'Bypassed Instagram datacenter login walls by automatically pulling matching public profile avatars, display names, bios, and recent feed photos via Meta Threads and archived web snapshots.',
      'Auto-retried previously empty Instagram client entries once per session and added a direct Google lookup link next to each profile preview.'
    ]
  },
  {
    version: '1.8.0',
    date: '2026-12-02',
    title: 'Instagram Profile & Feed Previews',
    changes: [
      'Added automatic Instagram profile previews (avatar, display name, bio snippet, and recent feed thumbnails or profile card) for every client with an Instagram handle.',
      'Included Instagram profile avatars and feed thumbnails in exported Share Card JPEG graphics, with lightbox viewing and one-click refresh inside Client Details.',
      'Added CORP-safe Instagram CDN image proxying and static GitHub Pages fallbacks so profile photos and grid previews load cleanly everywhere.'
    ]
  },
  {
    version: '1.7.0',
    date: '2026-12-02',
    title: 'Pinterest Aesthetic Previews & Shareable JPEG Client Cards',
    changes: [
      'Added automatic Pinterest board aesthetic previews for every client with a Pinterest link, rendered in a large expandable panel inside Client Details.',
      'Added a Share Card button that generates and downloads a clean, high-resolution JPEG graphic of the client brief including Past Shoot gallery covers and Pinterest board previews.',
      'Added an SSRF-protected image proxy and CORS-safe image export pipeline for reliable card downloads across local and GitHub Pages hosting.'
    ]
  },
  {
    version: '1.6.1',
    date: '2026-12-02',
    title: 'Studio Monogram Favicon',
    changes: [
      'Added the custom MP studio monogram logo as the browser favicon and Apple Touch Icon.'
    ]
  },
  {
    version: '1.6.0',
    date: '2026-12-02',
    title: 'Version History & GitHub Changelog',
    changes: [
      'Added an info ("i") button next to Drive Sync opening an in-app Version History & Changelog window.',
      'Synced semantic version tracking across the app, package metadata, and GitHub README changelog.'
    ]
  },
  {
    version: '1.5.0',
    date: '2026-12-02',
    title: 'Targeted Search, Date Ranges & Bulk Tools',
    changes: [
      'Added field-specific search scopes: Email Only, Phone Only, Venue / Location, Inquiry Notes, Name, Tags, and Instagram.',
      'Added Inquired Date and Session Date range filtering (Past 7 Days, Past 30 Days, Past 3 / 6 / 12 Months, specific years like 2024 Only, Older Than Date, After Date, and Custom Range).',
      'Added multi-select checkboxes (with Shift+Click range selection and Select All) plus a Bulk Actions Bar to Mark Booked, change status, add/remove tags, export CSV, or bulk delete with confirmation.'
    ]
  },
  {
    version: '1.4.0',
    date: '2026-11-30',
    title: 'Client Ledger Rebrand, Google Drive Sync & GitHub Pages',
    changes: [
      'Named the workspace Client Ledger and eliminated light/dark mode transition flicker.',
      'Added Google Sign-In & Drive Sync to store and sync Client Ledger Catalog.json across devices, alongside portable .json backup export/restore.',
      'Configured relative asset bundling and GitHub Actions deployment for turnkey GitHub Pages hosting.'
    ]
  },
  {
    version: '1.3.0',
    date: '2026-11-29',
    title: 'Modeling List & Past Shoot Gallery Covers',
    changes: [
      'Added the Modeling List tab for Potential Model Couple prospects with editable future shoot concept, location, pricing, and extra notes.',
      'Added past shoot gallery links that pull unique background cover photos onto client detail cards and list thumbnails.',
      'Added sharper window borders and elevation shadows between panels.'
    ]
  },
  {
    version: '1.2.0',
    date: '2026-11-28',
    title: 'HoneyBook Styling, Mobile Redesign & Map Quick-Jump',
    changes: [
      'Redesigned the UI to match HoneyBook light styling while preserving a dark mode toggle.',
      'Made mobile layouts list-first with a collapsible sticky bottom search & filter dock and full-screen client detail sheet.',
      'Removed the 50-row mobile spreadsheet cap and added double-click from Client Map pins or rows to open the client directly in the Directory.'
    ]
  },
  {
    version: '1.1.0',
    date: '2026-11-27',
    title: 'HoneyBook Import, Resizable Panels & Keyboard Controls',
    changes: [
      'Added HoneyBook spreadsheet (.xlsx / .csv) Inquiries tab importing with duplicate detection.',
      'Moved client details into a top-mounted resizable window with bounded scrollable notes and quick X delete buttons.',
      'Added full keyboard navigation across tabs, rows, search (/), edit (Enter), and delete confirmation dialogs.'
    ]
  },
  {
    version: '1.0.0',
    date: '2026-11-26',
    title: 'Initial Client Ledger & Map Launch',
    changes: [
      'Launched Client Directory with add/edit modal, status filtering, and CSV export.',
      'Integrated interactive Google Maps Client Map with geocoded pins and Places location autocomplete.'
    ]
  }
];

export const APP_VERSION = CHANGELOG_ENTRIES[0].version;
