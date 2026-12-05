# Get the APK — cloud build, nothing installed locally

The APK is built on GitHub Actions. The laptop needs only **git** and the **GitHub CLI**;
no Node, Java, Android Studio or Android SDK.

The workflow (`.github/workflows/android.yml`) installs Node 22 + Temurin 21 + Android SDK 35,
runs `npx cap add android`, `npx cap sync android`, `./gradlew assembleDebug`, and uploads
`pdfmaster-debug-apk` (debug-signed, installs directly on any phone).

---

## Step 1 — log in once (interactive, 30 seconds)

```powershell
gh auth login
```

Pick: **GitHub.com** → **HTTPS** → **Login with a web browser**, paste the code it shows.

Verify: `gh auth status`

---

## Step 2 — publish the repo (starts the build)

```powershell
cd "C:\Users\dell\OneDrive\Documents\Default Project\pdfmaster"
gh repo create pdfmaster --public --source=. --remote=origin --push
```

`--public` matters: GitHub Pages on a private repo needs a paid plan.
If `pdfmaster` is taken, use another name in every command.

---

## Step 3 — wait for the build

```powershell
gh run watch (gh run list --workflow android.yml --limit 1 --json databaseId --jq '.[0].databaseId')
```

First run takes 4–8 minutes (Gradle downloads). Later runs are ~2 minutes with the cache.

---

## Step 4 — download the APK

```powershell
$run = gh run list --workflow android.yml --limit 1 --json databaseId --jq '.[0].databaseId'
New-Item -ItemType Directory -Force dist | Out-Null
gh run download $run --name pdfmaster-debug-apk --dir dist
```

Result: `dist\app-debug.apk`.

Browser alternative: **Actions → Build Android APK → latest run → Artifacts → pdfmaster-debug-apk**.
Artifacts are kept for 90 days.

If the run fails, open the failed step in the Actions log — the usual cause is a Capacitor
version bump; the workflow pins `^7.0.0` so a `npm install` refresh normally fixes it.

---

## Install on the phone

1. Copy `app-debug.apk` to the phone (USB, Drive, or `gh run download` on the phone is not
   possible — use the browser download link from the Actions page).
2. Tap the file → allow **Install unknown apps** for your browser/file manager.
3. Open **PDF Master**.

Because it is debug-signed, Play Protect may show a warning — choose *Install anyway*.
For a Play Store release you need a keystore and a signed AAB; that is a separate step.

---

## Optional — instant phone preview via GitHub Pages

```powershell
$owner = gh api user --jq .login
gh api --method POST "repos/$owner/pdfmaster/pages" -f build_type=workflow
gh workflow run pages.yml
```

The app is then live at `https://<owner>.github.io/pdfmaster/` and can be installed as a PWA
from Chrome (*Menu → Add to Home screen*).

---

## Regenerating the Android project locally (not needed for CI)

```powershell
npm install
npx cap add android
npx cap sync android
```

All of the above also runs headlessly inside the workflow.
