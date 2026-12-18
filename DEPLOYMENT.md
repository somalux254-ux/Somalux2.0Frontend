# SomaLux Deployment Guide

This project uses separate frontend and backend deployments.

```text
Frontend: https://somalux.co.ke
Backend:  https://somalux-backend-xfq9.onrender.com
```

## 1. GitHub Repositories

Use separate repositories:

- Frontend: `Somalux2.0Frontend`
- Backend: `Somalux2.0Backend`
- Books: create a public `SomaluxBooks` repository under `somalux254-ux` and initialize its `main` branch (for example, with a README).
- Book covers: create a separate public `SomaluxBookCovers` repository under `somalux254-ux` and initialize its `main` branch.
- Past papers: create a public `SomaluxPastPapers` repository under `PaltechSomalux` and initialize its `main` branch.

Keep secrets out of GitHub. Do not commit `.env` files, `node_modules`, or build output.

Book PDFs are stored in `SomaluxBooks`; extracted and manually uploaded book-cover images are stored in `SomaluxBookCovers`. Both repositories must be public because readers load their public raw-file URLs. Book metadata, authentication, and app activity still use Supabase. Book PDFs are limited to 50 MB and covers to 10 MB.

## 2. Deploy the Backend to Render

Create a Render **Web Service** connected to `Somalux2.0Backend`.

```text
Branch: main
Root Directory: leave blank
Build Command: npm ci --omit=dev
Start Command: npm start
```

The backend repository contains `index.js` and `package.json` at its root, so do not set the Root Directory to `backend`.

Add backend environment variables in Render. Use values from your private local `.env` file, but rotate any credentials that were previously exposed.

Important variables include:

```text
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
GITHUB_BOOKS_OWNER=somalux254-ux
GITHUB_BOOKS_REPO=SomaluxBooks
GITHUB_BOOKS_BRANCH=main
GITHUB_BOOKS_TOKEN
GITHUB_BOOK_COVERS_OWNER=somalux254-ux
GITHUB_BOOK_COVERS_REPO=SomaluxBookCovers
GITHUB_BOOK_COVERS_BRANCH=main
GITHUB_BOOK_COVERS_TOKEN
GITHUB_PAST_PAPERS_OWNER=PaltechSomalux
GITHUB_PAST_PAPERS_REPO=SomaluxPastPapers
GITHUB_PAST_PAPERS_BRANCH=main
GITHUB_PAST_PAPERS_TOKEN
AGORA_APP_ID
AGORA_APP_CERTIFICATE
GOOGLE_BOOKS_API_KEY
GOOGLE_API_KEY
GOOGLE_CSE_ID
EMAIL_HOST
EMAIL_PORT
EMAIL_USER
EMAIL_PASS
EMAIL_FROM
ADMIN_EMAILS
```

Create a fine-grained GitHub token restricted to the `SomaluxBooks` repository with **Contents: Read and write** permission. Set it as `GITHUB_BOOKS_TOKEN` in the backend's local environment and Render environment variables only. Never put this token in frontend configuration or commit it.

Create a separate fine-grained token restricted to `SomaluxBookCovers` with **Contents: Read and write** permission. Set it as `GITHUB_BOOK_COVERS_TOKEN` in the backend environment only. The admin Content > Book Covers tab lists stored images and has a migration action for existing covers still in `SomaluxBooks`.

Create a separate fine-grained token for the `SomaluxPastPapers` repository under `PaltechSomalux`, with **Contents: Read and write** permission. Set it as `GITHUB_PAST_PAPERS_TOKEN` in the backend environment only. Past-paper files use this repository; book uploads continue to use `SomaluxBooks`.

Confirm the backend health URL returns JSON showing that the service is running.

## 3. Deploy the Frontend

Build the frontend and publish the `build` directory with your static web host:

```text
Build command: npm run build
Publish directory: build
```

Add these frontend environment variables to the hosting provider:

```text
REACT_APP_API_URL=https://somalux-backend-xfq9.onrender.com
REACT_APP_SUPABASE_URL=https://qvlcgnegumsuibxuguat.supabase.co
REACT_APP_SUPABASE_ANON_KEY=your_supabase_anon_key
REACT_APP_GOOGLE_WEB_CLIENT_ID=your_web_oauth_client_id
```

Do not add `SUPABASE_SERVICE_ROLE_KEY` to the frontend.

## 4. Connect a Custom Domain

Point the frontend custom domain, such as `somalux.co.ke`, to the static frontend deployment. Keep the backend on its Render URL or a separate API subdomain such as `api.somalux.co.ke`.

The root website should display the frontend, while the backend health URL should display JSON.

## 5. Build, install, and publish the Android APK

Install GitHub CLI and authenticate it once:

```powershell
gh auth login
```

Ensure a published GitHub Release already exists in `Somalux2.0Frontend`, and connect and authorize one Android device over ADB. If multiple devices are connected, select the target with `ANDROID_DEVICE_SERIAL`.

Run the full release flow:

```powershell
npm run release
```

The release builds the production frontend first, then validates and publishes source changes from both `Somalux2.0Frontend` and `Somalux2.0Backend` before syncing Capacitor or publishing the OTA bundle and APK. Changed non-ignored files are committed on `main` and pushed; common environment and signing-key files are blocked. The release stops if either repository is on another branch or its remote has commits that are not in the local checkout. If there are no source changes, it checks both repositories and continues without creating commits. To check source status and backend JavaScript syntax without committing or pushing, run `npm run release:sources:check`.

It then checks access to the existing `Somalux` release in the `Somalux2.0Frontend` repository, verifies Android signing, syncs Capacitor, builds the signed release APK, installs it on the selected Android device, and replaces that release's `Somalux.apk` asset. It does not publish to the separate `Joblink` release. The APK output is:

```text
android\app\build\outputs\apk\release\app-release.apk
```

The SomaLux GitHub Release page is:

```text
https://github.com/somalux254-ux/Somalux2.0Frontend/releases/tag/Somalux
```

The release APK asset is named `Somalux.apk`; its direct download URL is `https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Somalux/Somalux.apk`.

The release process requires the SomaLux signing files in `android\keystore.properties` and `android\app\somalux-release.jks`. Keep both files private and never commit the keystore or its passwords.

## 6. Google Sign-In Certificates

The Web OAuth client ID is passed to the plugin. Google Cloud must also contain Android OAuth clients for the package and signing certificates.

```text
Package name: com.somalux.app
```

Register the SHA-1 certificate for each build type:

- Debug/live reload: debug keystore SHA-1
- Local release APK: local release keystore SHA-1
- Google Play: Play Console app-signing SHA-1

The certificate must match the APK actually installed on the device.

## 7. Updating the Project

For frontend changes:

```powershell
npm run build
$git = "C:\Program Files\Git\cmd\git.exe"
& $git add .
& $git commit -m "Update frontend"
& $git push
```

For an updated APK:

```powershell
npm run release
```

Run `npm run release` to push pending frontend and backend changes and replace `Somalux.apk` on the `Somalux` GitHub Release. `npm run android:release` uses the same source-publish checks when called directly.

For debug live reload:

```powershell
npm start
```

This restarts the SomaLux backend on port 5000 and React frontend on port 3000, then syncs and rebuilds the Android debug APK, installs it on the connected device, and relaunches the app. Stop any other application currently using ports 3000 or 5000 first.

## 8. Troubleshooting

### Google sign-in fails in release but works in debug

Register the release APK SHA-1 in Google Cloud. Debug and release APKs use different signing certificates.

### The APK prompt appears inside the APK

The prompt is intended for the web frontend only. Rebuild and reinstall the latest APK after frontend changes.
