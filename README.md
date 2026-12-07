# PDF Master

**Offline PDF reader, scanner and editor for Android — by ASHOK BHATI.**

No account. No upload. Every byte stays on the phone.

Built as a vanilla-JS PWA (`www/`) and wrapped with Capacitor so the same code ships as an
installable Android APK. Everything below runs client-side using pdf.js, pdf-lib, JSZip and
mammoth, which are vendored in `www/vendor/` — no npm build step, no server.

---

## What is inside

### Reader
- Continuous vertical viewer with lazy page rendering (only visible pages are drawn)
- Fit-to-width scaling, DPR-aware crisp rendering, 50–400 % zoom
- Page jump, page counter, remembered last-read page per document
- Night reading mode (inverted colours, easy on the eyes)
- Thumbnail drawer, full-text search with hit counter
- Share sheet, print, save a copy, document info
- Recent library in IndexedDB with page thumbnails

### Edit
- **Merge** any number of PDFs in pick order
- **Compress** with four quality presets (re-renders pages as optimised JPEGs)
- **Doodle** freehand ink on any page
- **Add text** with size and colour, tap to place
- **Signature** — draw once, place anywhere, flattened into the PDF
- **Lock** — real AES-256 password encryption (open + owner password)
- **Unlock** — strips owner passwords and permission flags
- Watermark, page numbers, metadata editor
- Rotate, delete, reorder and extract pages

### Convert
- Image → PDF (multi-select, auto-fit to A4)
- Text → PDF, DOCX → PDF (mammoth + typeset layout)
- PDF → JPG (ZIP for multi-page), PDF → Text, PDF → Word (.docx)
- PPTX → PDF (slide text layout) and PDF → PPTX (one slide image per page)

### Design
- Clean flat interface (v1.11 "Paper"): solid surfaces, docked bars, five themes — Paper, Ocean, Ink, Forest and AMOLED
- Greeting home with glass search, recents, favourites, all files and a tools grid
- Distraction-free reader: chrome hides while you scroll, floating page controls
- Light and dark themes with a one-tap toggle, plus a reduce-motion switch for low-end phones
- Private space: hidden photos and videos behind a PIN or fingerprint — no visible button, swipe down on the More page to open it. Files are encrypted with AES-256 using the PIN and survive app uninstall

### Capture
- Smart Scan: camera capture (with the proper Android camera permission), contrast enhancement, multi-page PDF
- ID card scan: front + back on one A4 sheet
- Import / print existing PDFs through the Android system print dialog
- Open PDFs from other apps, and set PDF Master as the default PDF viewer
- Save results to Downloads/PDF Master, Documents/PDF Master or the share sheet

---

## Project layout

```
pdfmaster/
  www/                 the app (HTML/CSS/JS, offline assets)
    js/                app shell, reader, tools, storage
    vendor/            pdf.js, pdf-lib, JSZip, mammoth
    icons/             launcher icons
  capacitor.config.json
  .github/workflows/   cloud APK build + GitHub Pages deploy
  README-BUILD.md      how to get the APK without installing Android tooling
```

## Run it

- **Browser / PWA:** serve `www/` over http and open it, or deploy with
  `.github/workflows/pages.yml`. Install from Chrome → *Add to Home screen*.
- **Android APK:** see [README-BUILD.md](README-BUILD.md). The APK is compiled on GitHub
  Actions; nothing needs to be installed on the local machine.

---

© 2026 ASHOK BHATI · crafted with pdf.js and pdf-lib.
