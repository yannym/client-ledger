export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: string[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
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
