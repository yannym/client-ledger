# Client Ledger

Studio client database with HoneyBook CRM spreadsheet parsing, interactive Google Maps client atlas, Modeling List planning, past-shoot gallery cover previews, and cross-device Google Drive catalog sync.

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

## Local Development

```bash
npm install
npm run dev
```
