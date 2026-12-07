# Changelog

## 1.13

### Fixed
- Reader zoom in/out jumped to page 1 and lost your reading position: re-render now keeps the same page and relative scroll position locked while pages redraw.
- Page placeholders no longer collapse during zoom/re-render (caused scroll jump).
## 1.12

### New
- Long-press a file (or right-click on desktop) for a full action sheet: Open, favourite, Rename, Share, Save a copy, Duplicate and Properties, plus Delete.
- Properties dialog shows name, pages, size, favourite state, reading position and last-opened time.

### Fixed
- Scrolling did not work on Android at all: `overflow-x:hidden` on html/body turned the page into a nested scroll container in the Android WebView. The app now uses `overflow-x:clip`, which hides sideways overflow without blocking touch scrolling.
- After installing an APK over an older build, the old cached HTML/CSS could survive; service-worker caches are now dropped once per APK update and the app shell is fetched fresh.

## 1.11

### New
- Redesigned UI: flat "Paper" look, docked tab/reader bars, five switchable themes (Paper, Ocean, Ink, Forest, AMOLED) chosen in More â†’ Theme; saved and applied before first paint.
- New logo and icons (PWA, maskable, Android launcher, store).
- Reader: pinch-to-zoom, double-tap zoom, tap to show/hide toolbars, reading-progress bar, password prompt for protected PDFs, lazy thumbnails, search as you type with "No match" state.
- Library: rename, share and delete a single file; reading progress on file cards; optional name on Home.
- Merge: reorder files with up/down buttons.

### Fixed
- App looked zoomed-out / "desktop mode" on phones: viewport is now locked and nothing can overflow horizontally (tested at 360px and 320px).
- Reader zoom stretched the page; zoomed pages now keep their aspect ratio and pan sideways.
- Pages stayed in memory forever; off-screen pages are now released.
- Current-page counter followed the wrong page; it now follows the scroll position.
- Back button looped between screens and returned to finished tool screens.
- Library loaded every PDF's bytes on each Home render; file bytes now live in a separate store (DB v2, old files keep working).
- Doodle: saving replaced the whole page with a blurry low-res bitmap and "Undo" cleared everything. Now only the ink layer is saved, with real undo and multi-page support.
- Edit PDF: text looked smaller in the preview than in the saved file; fixed. Non-Latin text (e.g. Hindi) is now rendered as an image instead of failing.
- Unlock: password-protected files were saved as corrupt PDFs without asking for the password; now asks, and says so when a file is not protected.
- All other tools refuse encrypted PDFs with a clear message instead of writing garbage.
- Lock: result is saved and exported without trying to open a file that now needs a password.
- Docx to PDF printed literal "#" before headings and dropped lists and tables.
- Text to PDF crashed on tabs and over-long words, and on non-Latin text (now replaced with "?" plus a warning).
- PDF to Text lost spaces between words.
- Image to PDF: EXIF rotation, WebP and transparency now handled; landscape images get landscape pages.
- Properties tool no longer stamps the author's name into other people's files.
- Compress no longer saves a result that is bigger than the original.
- Split: "Every N pages" had a nonsensical default.
- Android: file picker now maps .txt/.docx/.pptx to MIME types, and picked files support `.text()`.
- File names are escaped (no HTML injection from odd file names).
- Offline: service worker now precaches the lock and PPTX engines; cache bumped to v12.
- Hinglish error messages in the PIN dialog replaced with English.

