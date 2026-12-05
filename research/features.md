# PDFMaster — Feature Audit vs. Mobile PDF Apps

Stack: offline PWA (vanilla JS) + Capacitor Android. Vendor libs: pdf.js, pdf-lib, JSZip, mammoth.
Difficulty: E = easy · M = medium · H = hard · X = impractical client-side/offline

| Feature | Difficulty | Library / approach | Priority |
|---|---|---|---|
| Open local file + recents library (IndexedDB) | E | File API + IndexedDB | P0 |
| Fast viewer: vertical scroll, zoom, night mode | E | pdf.js | P0 |
| Thumbnail sidebar, page jump | E | pdf.js | P0 |
| Text search | E | pdf.js getTextContent | P0 |
| Annotate: ink, text, signature | M | canvas overlay + pdf-lib | P0 |
| Merge / split / extract / delete / reorder / rotate | E | pdf-lib copyPages | P0 |
| Images → PDF | E | pdf-lib embedJpg/embedPng | P0 |
| Save + share + print | E | Web Share API, iframe print | P0 |
| Page numbers, watermark, metadata | E | pdf-lib drawText | P1 |
| Signature pad + placement | E | canvas + pdf-lib | P1 |
| PDF → images (zip) | E | pdf.js render + JSZip | P1 |
| PDF → text / Word | M | pdf.js text lines → docx XML | P1 |
| DOCX → PDF | M | mammoth → text layout → pdf-lib | P1 |
| Compress (rasterise, quality slider) | M | pdf.js → JPEG → pdf-lib | P1 |
| Unlock (owner password / restrictions) | M | pdf-lib ignoreEncryption, raster fallback | P1 |
| Camera scan + B/W enhance | M | getUserMedia + canvas | P1 |
| Password protect (AES) | H | needs qpdf-wasm / @cantoo/pdf-lib fork | P2 |
| OCR (searchable scans) | H | tesseract.js ~12MB wasm, slow on phones | P2 |
| Redaction (true removal) | H | rasterise page, drop text layer | P2 |
| PDF → PPT / Excel | X | layout reconstruction unreliable | P2 |
| PDF/A | X | needs veraPDF-grade validation | P2 |
| AI summary / chat / cloud sync | X | requires server | P2 |

## UX gaps competitors have
- Upload-first, account-gated editing; "offline" is a paid desktop perk.
- Saving annotations is non-obvious; users lose work.
- Last-read page/scroll often not remembered across app kills.
- Batch ops are premium-only everywhere.
- Scanners watermark exports and phone home.
- Page reorder hidden behind long-press menus.
- No undo for annotations.
- Large (200MB+) scans crash cheap readers.

## Growth ideas
- Free core + one-time Pro unlock (batch, OCR packs) — no subscription fatigue.
- Encrypted local vault + biometrics as the privacy hook.
- Auto-resume reading, recents grid, default PDF handler via share/open intents.
- Scan-to-PDF as the daily habit → funnels into sign/merge.
- Optional OCR language packs as add-ons.
