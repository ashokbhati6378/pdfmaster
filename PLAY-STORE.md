# Play Store release — PDF Master

Everything Play Console asks for is prepared in `store/`. The signed bundle is built in the cloud by
`.github/workflows/release.yml` — no Android SDK needed locally.

## 1. One-time setup (already done in this repo)

| Secret | Purpose |
|---|---|
| `KEYSTORE_BASE64` | base64 of `upload.jks` (upload key) |
| `KEYSTORE_PASSWORD` | keystore password |
| `KEY_PASSWORD` | key password |
| `KEY_ALIAS` | `pdfmaster` |

The keystore itself is also kept locally at `.keystore/upload.jks` with the password in
`.keystore/README-PASSWORD.txt`. **Back this up and never lose it** — every future update of the app
must be signed with the same key (or with Play App Signing, the same upload key).

## 2. Build the signed AAB

```bash
gh workflow run release.yml -f mode=build
gh run list --workflow release.yml --limit 1
gh run download <run-id> --name pdfmaster-play-aab --dir dist
```

Output: `dist/app-release.aab` (~5 MB). Or trigger the workflow from the GitHub UI:
**Actions → Play Store AAB → Run workflow → mode: build**.

## 3. Upload to Play Console (manual, needs your account)

1. Open <https://play.google.com/console> → **Create app**
   - App name: `PDF Master: Scan, Edit, Sign`
   - Default language: English (India)
   - App or game: App · Free
   - Accept declarations
2. **Dashboard → Set up your app** — fill all sections:
   - App access: *All functionality is available without special access*
   - Ads: *No ads*
   - Content rating questionnaire: answer **No** to everything (no violence, no user content sharing)
   - Target audience: 13+ / general
   - Data safety: **No data collected, no data shared** (see `store/listing.md`)
   - Privacy policy: `https://ashokbhati6378.github.io/pdfmaster-privacy/`
3. **Store listing** — copy from `store/listing.md`:
   - Short + full description
   - App icon: `store/icon-512.png`
   - Feature graphic: `store/feature-graphic.png`
   - Phone screenshots: `store/screenshot-1..4.png`
4. **Release → Testing → Internal testing → Create new release**
   - Upload `app-release.aab`
   - Release notes from `store/listing.md`
   - Roll out → add your own email as tester → install from the opt-in link (5 min, no review wait)
5. **Production → Create new release** → upload the same AAB → roll out
   - First release with a new developer account goes through Google review: **1–3 days**

## 4. App details used

- **Package name / applicationId:** `com.ashokbhati.pdfmaster` (cannot be changed after the first upload)
- **Version name / code:** `1.0` / `1` (bump both in `android/app/build.gradle` before the next upload)
- **Min SDK:** 23 (Android 6.0) · **Target SDK:** 35 (Android 15)
- **Signing:** upload key + Play App Signing (recommended, default in Play Console)

## 5. Updating the app later

```bash
# bump versionCode/versionName in capacitor.config.json or android/app/build.gradle
git add -A && git commit -m "v1.1" && git push
gh workflow run release.yml -f mode=build
# download and upload the new .aab to Play Console → Production → new release
```

Play requires `versionCode` to increase with every upload.

## 6. Notes

- Play Store requires a **Google Play Console account** (one-time US$25) and identity verification.
  Uploading cannot be automated from this repo without a Play Developer API service account.
- `mode=generate-key` in the workflow exists only to create the keystore once; it is not needed again.
- The debug APK (`dist/PDFMaster-ASHOK-BHATI-v1.0.apk`) is for direct sideloading/testing only —
  Play does not accept APKs for new apps.
